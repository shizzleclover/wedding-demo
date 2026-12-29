// POST /api/gate  (header x-gate-pin)
//   { action: 'login' } | { action: 'checkin', code } | { action: 'search', q } | { action: 'stats' }
const { route, send, fail, body, clean, normCode, isGate, GATE_PIN, store } = require('./_lib');

const view = (g) => ({ name: g.name, code: g.code, phoneEnd: g.phone.slice(-4), attending: g.attending, revoked: !!g.revoked, checkedInAt: g.checkedInAt });

module.exports = route('gate', async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (!GATE_PIN) return send(res, 503, { error: 'Set GATE_PIN in the Vercel environment variables.' });
  if (!isGate(req)) return send(res, 401, { error: 'Wrong PIN.' });
  try {
    const b = await body(req), s = await store();
    const stats = async () => { const [checkedIn, attending] = await Promise.all([s.countCheckedIn(), s.countAttending()]); return { checkedIn, attending }; };

    if (b.action === 'login' || b.action === 'stats') return send(res, 200, await stats());

    if (b.action === 'search') {
      const q = clean(b.q, 40);
      if (q.length < 2) return send(res, 200, { results: [] });
      return send(res, 200, { results: (await s.search(q)).map(view) });
    }

    if (b.action === 'checkin') {
      const code = normCode(b.code);
      const g = code && (await s.byCode(code));
      if (!g) return send(res, 200, { status: 'bad', ...(await stats()) });
      if (g.revoked) return send(res, 200, { status: 'revoked', guest: view(g), ...(await stats()) });
      if (!g.attending) return send(res, 200, { status: 'declined', guest: view(g), ...(await stats()) });
      const done = await s.checkIn(code, new Date().toISOString());
      if (done) return send(res, 200, { status: 'ok', guest: view(done), ...(await stats()) });
      return send(res, 200, { status: 'used', guest: view(await s.byCode(code)), ...(await stats()) });
    }

    send(res, 400, { error: 'Unknown action.' });
  } catch (e) { fail(res, e); }
});
