// GET /api/public  -> recent wishes (first names only). Seat numbers stay private (admin only).
const { route, send, fail, firstName, store } = require('./_lib');

module.exports = route('public', async (req, res) => {
  try {
    const s = await store();
    const notes = await s.wishes();
    const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
    send(res, 200, {
      wishes: notes.map((g) => ({ text: g.note, who: cap(firstName(g.name)) })),
    });
  } catch (e) { fail(res, e); }
});
