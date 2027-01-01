// POST /api/gate  (header x-gate-pin, or the admin password)
//   { action: 'login' } | { action: 'stats' }
//   { action: 'checkin', code }
//   { action: 'undo', code }                 -> reverses a check-in made in the last 15 minutes
//   { action: 'roster' }                     -> guest list for scanning when the network drops
//   { action: 'sync', items: [{ code, at }] } -> uploads check-ins made offline
//   { action: 'search', q }
const { route, send, fail, body, clean, normCode, isGate, guard, approved, GATE_PIN, store } = require('./_lib');

const view = (g) => ({ name: g.name, code: g.code, phoneEnd: String(g.phone || '').slice(-4), attending: g.attending, approved: approved(g), revoked: !!g.revoked, checkedInAt: g.checkedInAt });
const statusOf = (g) => (!g ? 'bad' : g.revoked ? 'revoked' : !g.attending ? 'declined' : !approved(g) ? 'pending' : null);

module.exports = route('gate', async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (!GATE_PIN) return send(res, 503, { error: 'Set GATE_PIN in the Vercel environment variables.' });
  try {
    const s = await store();
    if (!(await guard(req, res, s, 'gate', isGate(req)))) return;
    const b = await body(req);
    const stats = async () => { const [checkedIn, attending] = await Promise.all([s.countCheckedIn(), s.countAttending()]); return { checkedIn, attending }; };

    if (b.action === 'login' || b.action === 'stats') return send(res, 200, await stats());

    if (b.action === 'roster') return send(res, 200, { guests: (await s.roster()).map(view), at: new Date().toISOString(), ...(await stats()) });

    if (b.action === 'search') {
      const q = clean(b.q, 40);
      if (q.length < 2) return send(res, 200, { results: [] });
      return send(res, 200, { results: (await s.search(q)).map(view) });
    }

    if (b.action === 'checkin') {
      const code = normCode(b.code);
      const g = code && (await s.byCode(code)), bad = statusOf(g);
      if (bad) return send(res, 200, { status: bad, guest: g ? view(g) : undefined, ...(await stats()) });
      const done = await s.checkIn(code, new Date().toISOString());
      if (done) return send(res, 200, { status: 'ok', guest: view(done), ...(await stats()) });
      return send(res, 200, { status: 'used', guest: view(await s.byCode(code)), ...(await stats()) });
    }

    if (b.action === 'undo') {
      const code = normCode(b.code);
      const g = code && (await s.undoCheckIn(code, new Date(Date.now() - 15 * 60000).toISOString()));
      return g ? send(res, 200, { ok: true, guest: view(g), ...(await stats()) }) : send(res, 400, { error: 'Only check-ins from the last 15 minutes can be undone here. Use the admin page.' });
    }

    if (b.action === 'sync') {
      const items = Array.isArray(b.items) ? b.items.slice(0, 500) : [], results = [];
      for (const it of items) {
        const code = normCode(it && it.code), at = new Date(it && it.at);
        const when = isNaN(at) || at > new Date() ? new Date().toISOString() : at.toISOString();
        const g = code && (await s.byCode(code)), bad = statusOf(g);
        if (bad) { results.push({ code, status: bad, name: g && g.name }); continue; }
        const done = await s.checkIn(code, when);
        results.push(done ? { code, status: 'ok' } : { code, status: 'used', name: g.name, checkedInAt: (await s.byCode(code)).checkedInAt });
      }
      return send(res, 200, { results, ...(await stats()) });
    }

    send(res, 400, { error: 'Unknown action.' });
  } catch (e) { fail(res, e); }
});
