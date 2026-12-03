/* global URL, Response, TextDecoder */
import { createHash, pbkdf2, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { promisify } from 'node:util'

const deriveLegacy = promisify(pbkdf2)
const deriveScrypt = promisify(scrypt)
const scheme = 'scrypt-v1:'
const iterations = 600_000
const loginPattern = /^[a-z0-9][a-z0-9_-]{2,31}$/
const recoveryPattern = /^[0-9a-f]{32}$/
const sessionPattern = /^Bearer ([a-f0-9]{64})$/
const sha256 = value => createHash('sha256').update(value).digest('hex')
const random = bytes => randomBytes(bytes).toString('hex')
const epoch = () => Math.floor(Date.now() / 1000)
const passwordHash = (password, salt) => deriveScrypt(password, Buffer.from(salt, 'hex'), 32, {
  N: 2 ** 14, r: 8, p: 5, maxmem: 32 * 1024 * 1024,
})

async function readPayload(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '') || !request.body) return null
  const reader = request.body.getReader()
  const bytes = new Uint8Array(4096)
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (size + value.length > bytes.length) {
        await reader.cancel()
        return null
      }
      bytes.set(value, size)
      size += value.length
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)))
  } catch {
    return null
  } finally {
    reader.releaseLock()
  }
}

async function takeAttempt(db, key, limit, windowStart) {
  const row = await db.prepare(`
    INSERT INTO hs_auth_attempt_windows (key, window_start, attempts) VALUES (?, ?, 1)
    ON CONFLICT(key) DO UPDATE SET attempts =
      CASE WHEN window_start < excluded.window_start THEN 1 ELSE attempts + 1 END,
      window_start = excluded.window_start
    WHERE window_start < excluded.window_start OR (window_start = excluded.window_start AND attempts < ?)
    RETURNING attempts
  `).bind(sha256(key), windowStart, limit).first()
  return Boolean(row)
}

async function limitAuth(request, db, action, login) {
  const now = epoch()
  const windowStart = Math.floor(now / 900) * 900
  const ip = request.headers.get('CF-Connecting-IP') || 'local'
  if (!(await takeAttempt(db, 'ip:' + ip, 30, windowStart))) return false
  if (action === 'register') return takeAttempt(db, 'registration:' + ip, 5, windowStart)
  return takeAttempt(db, 'account:' + login, 10, windowStart)
}

async function credential(password) {
  const salt = random(16)
  const hash = scheme + (await passwordHash(password, salt)).toString('hex')
  const recoveryCode = random(16)
  return { salt, hash, recoveryCode, recoveryHash: sha256(recoveryCode) }
}

export async function handleAuth(request, env, ctx) {
  const origin = request.headers.get('Origin')
  const headers = {
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
  }
  const json = (body, status = 200) => Response.json(body, { status, headers })
  if (!origin || origin !== env.FRONTEND_ORIGIN) return json({ error: 'origin_not_allowed' }, 403)
  headers['Access-Control-Allow-Origin'] = origin
  if (request.method === 'OPTIONS') {
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization'
    return new Response(null, { status: 204, headers })
  }
  if (request.method !== 'POST') return json({ error: 'not_found' }, 404)

  const action = new URL(request.url).pathname.slice('/auth/'.length)
  const db = env.DB
  let stage = 'request'
  try {
    if (action === 'logout') {
      const token = sessionPattern.exec(request.headers.get('Authorization') || '')?.[1]
      if (token) await db.prepare('DELETE FROM hs_auth_sessions WHERE token_hash = ?').bind(sha256(token)).run()
      return json({ status: 'signed_out' })
    }
    if (!['register', 'login', 'recover'].includes(action)) return json({ error: 'not_found' }, 404)
    const payload = await readPayload(request)
    const login = typeof payload?.id === 'string' ? payload.id.trim().toLowerCase() : ''
    const password = typeof payload?.password === 'string' ? payload.password.normalize('NFC') : ''
    if (!loginPattern.test(login) || [...password].length < 15 || [...password].length > 128) {
      return json({ error: 'invalid_input' }, 400)
    }
    stage = 'rate_limit'
    if (!(await limitAuth(request, db, action, login))) {
      headers['Retry-After'] = '900'
      return json({ error: 'try_later' }, 429)
    }
    ctx?.waitUntil(db.batch([
      db.prepare('DELETE FROM hs_auth_attempt_windows WHERE key IN (SELECT key FROM hs_auth_attempt_windows WHERE window_start < ? LIMIT 50)').bind(epoch() - 3600),
      db.prepare('DELETE FROM hs_auth_sessions WHERE token_hash IN (SELECT token_hash FROM hs_auth_sessions WHERE expires_at <= ? LIMIT 50)').bind(epoch()),
    ]).catch(() => {}))

    if (action === 'register') {
      stage = 'password_derivation'
      const next = await credential(password)
      stage = 'account_write'
      const identity = randomUUID()
      try {
        await db.batch([
          db.prepare("INSERT INTO identities (id, issuer, subject) VALUES (?, 'homestock', ?)").bind(identity, identity),
          db.prepare(`
            INSERT INTO hs_auth_accounts (identity_id, login_id, password_hash, password_salt, password_iterations, recovery_hash)
            VALUES (?, ?, ?, ?, ?, ?)
          `).bind(identity, login, next.hash, next.salt, iterations, next.recoveryHash),
        ])
      } catch (error) {
        if (await db.prepare('SELECT 1 AS found FROM hs_auth_accounts WHERE login_id = ?').bind(login).first()) {
          return json({ error: 'id_unavailable' }, 409)
        }
        throw error
      }
      return json({ recoveryCode: next.recoveryCode }, 201)
    }

    if (action === 'recover') {
      const code = typeof payload?.recoveryCode === 'string' ? payload.recoveryCode.trim().toLowerCase() : ''
      if (!recoveryPattern.test(code)) return json({ error: 'invalid_credentials' }, 401)
      const previous = sha256(code)
      const existing = await db.prepare('SELECT 1 AS found FROM hs_auth_accounts WHERE login_id = ? AND recovery_hash = ?')
        .bind(login, previous).first()
      if (!existing) return json({ error: 'invalid_credentials' }, 401)
      const next = await credential(password)
      const changed = await db.prepare(`
        UPDATE hs_auth_accounts SET password_hash = ?, password_salt = ?, password_iterations = ?,
          recovery_hash = ?, generation = generation + 1
        WHERE login_id = ? AND recovery_hash = ?
      `).bind(next.hash, next.salt, iterations, next.recoveryHash, login, previous).run()
      if (changed.meta.changes !== 1) return json({ error: 'invalid_credentials' }, 401)
      return json({ recoveryCode: next.recoveryCode })
    }

    const account = await db.prepare('SELECT * FROM hs_auth_accounts WHERE login_id = ?').bind(login).first()
    const stored = account?.password_hash || scheme + '0'.repeat(64)
    const salt = account?.password_salt || '0'.repeat(32)
    const useScrypt = stored.startsWith(scheme)
    const actual = useScrypt ? await passwordHash(password, salt) :
      await deriveLegacy(password, Buffer.from(salt, 'hex'), account.password_iterations, 32, 'sha256')
    const expected = Buffer.from(useScrypt ? stored.slice(scheme.length) : stored, 'hex')
    if (!account || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      return json({ error: 'invalid_credentials' }, 401)
    }

    const token = random(32)
    const expiresAt = epoch() + 8 * 3600
    const written = await db.prepare(`
      INSERT INTO hs_auth_sessions (token_hash, identity_id, generation, expires_at)
      SELECT ?, identity_id, generation, ? FROM hs_auth_accounts WHERE identity_id = ? AND generation = ?
    `).bind(sha256(token), expiresAt, account.identity_id, account.generation).run()
    if (written.meta.changes !== 1) return json({ error: 'invalid_credentials' }, 401)
    return json({ id: login, token, expiresAt })
  } catch {
    return json({ error: 'unavailable', stage }, 503)
  }
}

export async function resolveAccount(request, db) {
  const token = sessionPattern.exec(request.headers.get('Authorization') || '')?.[1]
  if (!token) return null
  return db.prepare(`
    SELECT account.identity_id, account.login_id
    FROM hs_auth_sessions AS session JOIN hs_auth_accounts AS account
      ON account.identity_id = session.identity_id AND account.generation = session.generation
    WHERE session.token_hash = ? AND session.expires_at > ?
  `).bind(sha256(token), epoch()).first()
}
