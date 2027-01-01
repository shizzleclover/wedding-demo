// POST /api/rsvp  { name, phone, email, attending, note, website, t }
// New "yes" RSVPs wait for the couple's approval; the pass is emailed once approved.
const { route, send, fail, body, clean, normPhone, normEmail, ipOf, tooMany, SLOW, uniqueCode, approved, passOf, store, log } = require('./_lib');
const { notifyCouple } = require('./_mail');

module.exports = route('rsvp', async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  try {
    const b = await body(req);
    const name = clean(b.name, 80), phone = normPhone(b.phone), email = normEmail(b.email), note = clean(b.note, 280), attending = b.attending !== false;

    // bot traps: a hidden field people never see, and forms filled faster than a human can type
    if (clean(b.website, 200) || Number(b.t) < 2500) { log('warn', { event: 'rsvp bot blocked', ip: ipOf(req) }); return send(res, 200, { attending: true, pending: true, name }); }
    if (name.length < 2 || !/[a-z]/i.test(name)) return send(res, 400, { error: 'Please add your full name.' });
    if (!phone) return send(res, 400, { error: 'Please enter a valid phone number, e.g. 0803 123 4567. From abroad, start with + and your country code.' });
    if (attending && !email) return send(res, 400, { error: 'Please add a valid email address. Your pass will be sent there.' });

    const s = await store();
    if (await tooMany(s, 'rsvp:' + ipOf(req), 20, 3600)) return send(res, 429, { error: SLOW });

    const now = new Date().toISOString();
    const save = async () => {
      const g = await s.byPhone(phone);
      if (g && g.revoked) return send(res, 403, { error: 'This RSVP was closed by the couple. Please call Inioluwa or Wale.' });
      if (attending && !(g && g.attending && approved(g))) {
        const [{ seatLimit }, taken] = await Promise.all([s.settings(), s.countAttending()]);
        if (taken >= seatLimit) return send(res, 409, { error: 'Sorry, all seats have been taken.' });
      }
      let out, fresh = false;
      if (g) {
        const set = { name, attending, note, updatedAt: now };
        if (email) set.email = email;
        if (attending && !g.attending) { set.approved = false; fresh = true; } // said no before, now yes: needs approval
        out = await s.update(g.code, set);
      } else {
        out = { code: await uniqueCode(s), name, phone, email, attending, approved: attending ? false : true, note, revoked: false, checkedInAt: null, createdAt: now, updatedAt: now };
        await s.insert(out); fresh = attending;
      }
      if (fresh) await notifyCouple(out);
      return send(res, 200, passOf(out));
    };
    try { await save(); } catch (e) { if (e && e.code === 11000) await save(); else throw e; }
  } catch (e) { fail(res, e); }
});
