// Local preview only (Vercel does not use this): serves the site and runs the /api functions.
//   node dev-server.js   -> http://localhost:3000 (or the next free port)
// Settings come from a .env file next to this one (gitignored), e.g.
//   MONGODB_URI=mongodb+srv://...
//   ADMIN_PASSWORD=...
//   GATE_PIN=...
// Without MONGODB_URI it uses temporary in-memory data, admin password and gate PIN "password".
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = __dirname;

const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ico': 'image/x-icon' };
const HIDDEN = /^\/(api|node_modules|\.git|dev-server\.js|package(-lock)?\.json|\.env)/;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost'), t0 = Date.now();
  // log every request (API calls also get a detailed JSON line from api/_lib.js)
  res.on('finish', () => console.log(new Date().toISOString() + '  ' + req.method.padEnd(5) + ' ' + String(res.statusCode).padEnd(4) + String(Date.now() - t0).padStart(5) + 'ms  ' + url.pathname + (req.headers.range ? '  (range)' : '')));
  const api = url.pathname.match(/^\/api\/([a-z]+)$/);
  if (api && fs.existsSync(path.join(ROOT, 'api', api[1] + '.js'))) {
    try { return await require('./api/' + api[1] + '.js')(req, res); } catch (e) { console.error('[dev-server] crash in /api/' + api[1], e); res.statusCode = 500; return res.end('{"error":"Server crashed, see terminal."}'); }
  }
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  if (!path.extname(p) && fs.existsSync(path.join(ROOT, p + '.html'))) p += '.html'; // /rsvp -> /rsvp.html
  const file = path.join(ROOT, path.normalize(p));
  if (HIDDEN.test(p) || !file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; return res.end('Not found'); }
  const size = fs.statSync(file).size, type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const range = req.headers.range && req.headers.range.match(/bytes=(\d*)-(\d*)/);
  if (range) { // audio needs byte ranges in some browsers
    const start = Number(range[1] || 0), end = range[2] ? Number(range[2]) : size - 1;
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' });
  fs.createReadStream(file).pipe(res);
});

let port = Number(process.env.PORT) || 3000;
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && port < 3020) { console.log('[dev-server] port ' + port + ' is busy, trying ' + (port + 1)); port++; return server.listen(port); }
  throw e;
});
server.on('listening', () => {
  const db = process.env.MONGODB_URI ? 'MongoDB (' + (process.env.MONGODB_URI.match(/@([^/?]+)/) || [, 'set'])[1] + ')' : 'in-memory (temporary, no MONGODB_URI)';
  console.log('\n  Wedding site:  http://localhost:' + port + '\n  Admin:         http://localhost:' + port + '/admin.html' + (process.env.ADMIN_PASSWORD ? '' : '  (password "password")') +
    '\n  Gate:          http://localhost:' + port + '/gate.html' + (process.env.GATE_PIN ? '' : '  (PIN "password")') + '\n  Data:          ' + db + '\n  API requests are logged below.\n');
});
server.listen(port);
