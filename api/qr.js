// GET /api/qr?code=TO-XXXXXX  -> PNG of that code's QR (used as the image in the pass email)
const { route, send, normCode } = require('./_lib');
const { qrPng } = require('./_mail');

module.exports = route('qr', async (req, res) => {
  const code = normCode(new URL(req.url, 'http://x').searchParams.get('code'));
  if (!code) return send(res, 400, { error: 'Missing code.' });
  res.statusCode = 200;
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.end(qrPng(code, 8));
});
