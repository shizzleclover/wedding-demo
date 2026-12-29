// GET /api/public  -> seats left and recent wishes (first names only) for the invitation page
const { route, send, fail, firstName, store } = require('./_lib');

module.exports = route('public', async (req, res) => {
  try {
    const s = await store();
    const [{ seatLimit }, taken, notes] = await Promise.all([s.settings(), s.countAttending(), s.wishes()]);
    const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
    send(res, 200, {
      seatLimit,
      seatsLeft: Math.max(0, seatLimit - taken),
      wishes: notes.map((g) => ({ text: g.note, who: cap(firstName(g.name)) })),
    });
  } catch (e) { fail(res, e); }
});
