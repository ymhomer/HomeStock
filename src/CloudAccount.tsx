import { useEffect, useState, type FormEvent } from 'react';

type Mode = 'login' | 'register' | 'recover';
type Session = { id: string; token: string; expiresAt: number };

const base = (import.meta.env.VITE_HOMESTOCK_API_URL as string | undefined)?.replace(/\/+$/, '');
const errorMessages: Record<string, string> = {
  invalid_input: 'Use an ID with 3–32 letters, digits, hyphens or underscores, and a password of 15–128 characters.',
  invalid_credentials: 'The ID or credentials are incorrect.',
  id_unavailable: 'That ID is unavailable.',
  try_later: 'Too many attempts. Please try again later.',
};

async function accountRequest(action: string, payload?: Record<string, string>, token?: string) {
  const response = await fetch(base + '/auth/' + action, {
    method: 'POST',
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    headers: {
      ...(payload && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: 'Bearer ' + token }),
    },
    body: payload && JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(errorMessages[result.error] || 'Account service is unavailable.');
  return result;
}

export function CloudAccount({ visible }: { visible: boolean }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('login');
  const [session, setSession] = useState<Session | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => setSession(null), Math.max(0, session.expiresAt * 1000 - Date.now()));
    return () => window.clearTimeout(timer);
  }, [session]);

  if (!visible || !base) return null;

  function select(next: Mode) {
    setMode(next);
    setError('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError('');
    try {
      const result = await accountRequest(mode, {
        id: String(fields.get('username') ?? ''),
        password: String(fields.get('password') ?? ''),
        ...(mode === 'recover' && { recoveryCode: String(fields.get('recovery-code') ?? '') }),
      });
      form.reset();
      if (mode === 'login') setSession(result);
      else setCode(result.recoveryCode);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Account service is unavailable.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!session || busy) return;
    setBusy(true);
    setError('');
    try {
      await accountRequest('logout', undefined, session.token);
    } catch {
      setError('Signed out here. The server session could not be revoked and will expire automatically.');
    } finally {
      setSession(null);
      setBusy(false);
    }
  }

  return <section className="settings-group">
    <h2>Cloud account</h2>
    <button className="settings-row" aria-expanded={open} onClick={() => setOpen(!open)}>
      {session ? 'Signed in as ' + session.id : 'Sign in or create an account'}
    </button>
    {open && <div className="backup-tools">
      {error && <p role="alert">{error}</p>}
      {code ? <>
        <p role="status">Save this recovery code somewhere private. It is shown once.</p>
        <label>Recovery code <input value={code} readOnly autoComplete="off" /></label>
        <div className="actions"><button className="primary" onClick={() => { setCode(''); select('login'); }}>I saved it</button></div>
      </> : session ? <>
        <p>Inventory on this device is still stored locally.</p>
        <button disabled={busy} onClick={() => void signOut()}>Sign out</button>
      </> : <>
        <form key={mode} onSubmit={submit}>
          <fieldset disabled={busy}>
            <legend>{mode === 'login' ? 'Sign in' : mode === 'register' ? 'Create account' : 'Reset password'}</legend>
            <label>Account ID <input name="username" type="text" autoComplete="username" autoCapitalize="none"
              autoCorrect="off" spellCheck={false} required minLength={3} maxLength={32} /></label>
            {mode === 'recover' && <label>Recovery code <input name="recovery-code" type="text" required
              autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={32} /></label>}
            <label>{mode === 'login' ? 'Password' : 'New password'} <input name="password" type="password" required
              minLength={15} maxLength={256} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
            {mode !== 'login' && <p>Use 15–128 characters. A long passphrase works.</p>}
            <div className="actions"><button className="primary" type="submit">
              {mode === 'login' ? 'Sign in' : mode === 'register' ? 'Create account' : 'Reset password'}
            </button></div>
          </fieldset>
        </form>
        <div className="actions">
          {mode !== 'login' && <button disabled={busy} onClick={() => select('login')}>Back to sign in</button>}
          {mode === 'login' && <>
            <button disabled={busy} onClick={() => select('register')}>Create account</button>
            <button disabled={busy} onClick={() => select('recover')}>Use recovery code</button>
          </>}
        </div>
      </>}
    </div>}
  </section>;
}
