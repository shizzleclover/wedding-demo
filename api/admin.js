// POST /api/admin  (header x-admin-key)
//   { action: 'list' }
//   { action: 'update', code, revoked?, checkedIn? }
//   { action: 'delete', code }
//   { action: 'settings', seatLimit }
const { route, send, fail, body, normCode, isAdmin, ADMIN_PASSWORD, store } = require('./_lib');

module.exports = route('admin', async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (!ADMIN_PASSWORD) return send(res, 503, { error: 'Set ADMIN_PASSWORD in the Vercel environment variables.' });
  if (!isAdmin(req)) return send(res, 401, { error: 'Wrong password.' });
  try {
    const b = await body(req), s = await store();

    if (b.action === 'list') {
      const [guests, settings] = await Promise.all([s.all(), s.settings()]);
      return send(res, 200, { guests, settings });
    }

    if (b.action === 'update') {
      const code = normCode(b.code), set = { updatedAt: new Date().toISOString() };
      if (typeof b.revoked === 'boolean') set.revoked = b.revoked;
      if (typeof b.checkedIn === 'boolean') set.checkedInAt = b.checkedIn ? new Date().toISOString() : null;
      const g = code && (await s.update(code, set));
      return g ? send(res, 200, { guest: g }) : send(res, 404, { error: 'Guest not found.' });
    }

    if (b.action === 'delete') {
      const code = normCode(b.code);
      if (!code) return send(res, 400, { error: 'Missing code.' });
      await s.remove(code);
      return send(res, 200, { ok: true });
    }

    if (b.action === 'settings') {
      const seatLimit = Math.floor(Number(b.seatLimit));
      if (!(seatLimit >= 1 && seatLimit <= 100000)) return send(res, 400, { error: 'Seat limit must be a number.' });
      await s.setSettings({ seatLimit });
      return send(res, 200, { settings: await s.settings() });
    }

    send(res, 400, { error: 'Unknown action.' });
  } catch (e) { fail(res, e); }
});
