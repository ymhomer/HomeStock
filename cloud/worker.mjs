/* global URL, Response */
export default {
  async fetch(request, env) {
    const headers = { 'Cache-Control': 'no-store' }
    const { pathname } = new URL(request.url)
    if (pathname !== '/health' || request.method !== 'GET') {
      return Response.json({ error: 'not_found' }, { status: 404, headers })
    }

    try {
      await env.DB.prepare('SELECT id FROM households LIMIT 0').all()
      return Response.json({ status: 'ready' }, { headers })
    } catch {
      return Response.json({ status: 'unavailable' }, { status: 503, headers })
    }
  },
}
