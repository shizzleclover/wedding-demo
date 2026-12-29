// POST /api/rsvp  { name, phone, attending, note }  -> the guest's pass
const { route, send, fail, body, clean, normPhone, uniqueCode, passOf, store } = require('./_lib');

module.exports = route('rsvp', async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  try {
    const b = await body(req);
    const name = clean(b.name, 80), phone = normPhone(b.phone), note = clean(b.note, 280), attending = b.attending !== false;
    if (name.length < 2 || !phone) return send(res, 400, { error: 'Please add your full name and a valid phone number.' });

    const s = await store();
    const now = new Date().toISOString();
    const save = async () => {
      const g = await s.byPhone(phone);
      if (g && g.revoked) return send(res, 403, { error: 'This RSVP was closed by the couple. Please call Inioluwa or Wale.' });
      if (attending && !(g && g.attending)) {
        const [{ seatLimit }, taken] = await Promise.all([s.settings(), s.countAttending()]);
        if (taken >= seatLimit) return send(res, 409, { error: 'Sorry, all seats have been taken.' });
      }
      if (g) return send(res, 200, passOf(await s.update(g.code, { name, attending, note, updatedAt: now })));
      const fresh = { code: await uniqueCode(s), name, phone, attending, note, revoked: false, checkedInAt: null, createdAt: now, updatedAt: now };
      await s.insert(fresh);
      return send(res, 200, passOf(fresh));
    };
    try { await save(); } catch (e) { if (e && e.code === 11000) await save(); else throw e; }
  } catch (e) { fail(res, e); }
});
