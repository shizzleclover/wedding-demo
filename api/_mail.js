// Emails through Resend (RESEND_API_KEY), plus a tiny PNG maker for the QR code (no extra packages).
const zlib = require('zlib');
const qrcode = require('../vendor/qrcode.js');
const { log } = require('./_lib');

const SITE = (process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : 'http://localhost:3000')).replace(/\/$/, '');
const FROM = process.env.RESEND_FROM || 'Tolu & Lanre <onboarding@resend.dev>';
const COUPLE = String(process.env.COUPLE_EMAIL || '').split(',').map((e) => e.trim()).filter(Boolean);

// ---------- QR code as PNG ----------
const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4), crc = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type), data]); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
const qrPng = (text, scale = 10) => {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), quiet = 4, size = (n + quiet * 2) * scale;
  const rows = Buffer.alloc((size + 1) * size, 255);
  for (let y = 0; y < size; y++) {
    rows[y * (size + 1)] = 0; // filter: none
    const r = Math.floor(y / scale) - quiet;
    for (let x = 0; x < size; x++) { const c = Math.floor(x / scale) - quiet; if (r >= 0 && c >= 0 && r < n && c < n && q.isDark(r, c)) rows[y * (size + 1) + 1 + x] = 0; }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 0; // 8-bit greyscale
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
};

// ---------- sending ----------
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sendMail = async (msg) => {
  const key = process.env.RESEND_API_KEY;
  if (!key) { log('warn', { event: 'email skipped', reason: 'RESEND_API_KEY is not set', subject: msg.subject }); return { ok: false, reason: 'Email is not set up (RESEND_API_KEY missing).' }; }
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: FROM, ...msg }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { log('error', { event: 'email failed', status: r.status, message: j.message || j.name, subject: msg.subject }); return { ok: false, reason: j.message || 'Email service error ' + r.status }; }
    log('info', { event: 'email sent', id: j.id, subject: msg.subject });
    return { ok: true };
  } catch (e) { log('error', { event: 'email failed', message: e.message }); return { ok: false, reason: 'Could not reach the email service.' }; }
};

const shell = (inner) => `<div style="background:#F4ECDF;padding:28px 12px;font-family:Georgia,'Times New Roman',serif;color:#1F150C">
<div style="max-width:520px;margin:0 auto;background:#FFFBF4;border:1px solid #E2D2B8;border-radius:8px;padding:32px 26px;text-align:center">
<div style="font-size:13px;letter-spacing:3px;text-transform:uppercase;color:#7A5718;font-family:Arial,sans-serif">Toluwanimi &amp; Olanrewaju</div>
${inner}
<p style="margin:28px 0 0;font-size:13px;color:#7A6650;font-family:Arial,sans-serif">Saturday, 13 February 2027 · 1:00 PM<br>Trenchard Hall, University of Ibadan<br>#CampToCovenant</p>
</div></div>`;

// to the couple: someone asked to attend
const notifyCouple = (g) => {
  if (!COUPLE.length) { log('warn', { event: 'email skipped', reason: 'COUPLE_EMAIL is not set' }); return Promise.resolve({ ok: false, reason: 'COUPLE_EMAIL missing' }); }
  return sendMail({
    to: COUPLE,
    subject: 'New RSVP to approve: ' + g.name,
    html: shell(`<h1 style="font-weight:400;font-size:28px;margin:18px 0 8px">New RSVP waiting</h1>
<p style="font-size:17px;margin:0 0 4px"><b>${esc(g.name)}</b></p>
<p style="font-size:15px;margin:0;color:#4A3826;font-family:Arial,sans-serif">${esc(g.phone)}${g.email ? ' · ' + esc(g.email) : ''}</p>
${g.note ? `<p style="font-style:italic;font-size:16px;margin:14px 0 0;color:#4A3826">"${esc(g.note)}"</p>` : ''}
<p style="margin:26px 0 0"><a href="${SITE}/admin.html" style="background:#3A2716;color:#FFFBF4;text-decoration:none;padding:14px 26px;border-radius:999px;font-family:Arial,sans-serif;font-size:14px;letter-spacing:1px">Open the guest list to approve</a></p>`),
  });
};

// to the guest: approved, here is the pass
const sendPass = (g) => sendMail({
  to: [g.email],
  subject: 'Your entry pass: Toluwanimi & Olanrewaju',
  html: shell(`<h1 style="font-weight:400;font-size:30px;margin:18px 0 6px">You're in, ${esc(g.name.split(' ')[0])}</h1>
<p style="font-size:16px;margin:0 0 22px;color:#4A3826">Here is your entry pass. Show this QR code at the gate. It admits one person and works once.</p>
<img src="${SITE}/api/qr?code=${encodeURIComponent(g.code)}" width="240" height="240" alt="Entry QR code ${esc(g.code)}" style="display:block;margin:0 auto;border:10px solid #fff;border-radius:6px">
<p style="font-size:20px;margin:16px 0 0"><b>${esc(g.name)}</b></p>
<p style="font-size:15px;margin:4px 0 0;color:#7A5718;font-family:Arial,sans-serif;letter-spacing:1px">Code ${esc(g.code)}</p>
<p style="font-size:14px;margin:22px 0 0;color:#4A3826;font-family:Arial,sans-serif">The QR is also attached as an image. Lost this email? <a href="${SITE}/rsvp.html#find" style="color:#3A2716">Find your pass here</a> with your phone number and first name.</p>
<p style="font-size:13px;margin:10px 0 0;color:#7A6650;font-family:Arial,sans-serif">At the gate, turn your screen brightness up.</p>`),
  attachments: [{ filename: 'Entry-pass-' + g.code + '.png', content: qrPng(g.code).toString('base64') }],
});

module.exports = { qrPng, notifyCouple, sendPass, SITE };
