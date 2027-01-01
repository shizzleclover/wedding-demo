// POST /api/find  { phone, firstName }  -> the guest's pass, if they said yes and were approved
const { route, send, fail, body, normPhone, firstName, ipOf, tooMany, SLOW, passOf, store } = require('./_lib');

module.exports = route('find', async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  try {
    const b = await body(req), s = await store();
    if (await tooMany(s, 'find:' + ipOf(req), 12, 900)) return send(res, 429, { error: SLOW });
    const phone = normPhone(b.phone), first = firstName(b.firstName);
    const nope = () => send(res, 404, { error: 'We could not find a pass for that phone number and first name.' });
    if (!phone || !first) return nope();
    const g = await s.byPhone(phone);
    if (!g || g.revoked || !g.attending || firstName(g.name) !== first) return nope();
    send(res, 200, passOf(g));
  } catch (e) { fail(res, e); }
});
