// Shared helpers for the API functions. Files starting with _ are not routes on Vercel.
// Data lives in MongoDB (MONGODB_URI). Without it, locally only, an in-memory store is used.
const crypto = require('crypto');

const ON_VERCEL = !!process.env.VERCEL;
const DEFAULT_SEATS = Number(process.env.SEAT_LIMIT) || 500;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || (ON_VERCEL ? '' : 'admin');
const GATE_PIN = process.env.GATE_PIN || (ON_VERCEL ? '' : '1234');

const send = (res, code, obj) => {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
};
const fail = (res, e) => {
  if (e && e.message === 'NO_DB') return send(res, 503, { error: 'Database is not set up yet (MONGODB_URI).' });
  console.error(e);
  send(res, 500, { error: 'Something went wrong. Please try again.' });
};

const body = async (req) => {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 20000) break; }
  try { return JSON.parse(raw || '{}'); } catch (e) { return {}; }
};

const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const normPhone = (v) => {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('234') && d.length === 13) d = '0' + d.slice(3);
  if (d.length === 10 && !d.startsWith('0')) d = '0' + d;
  return d.length >= 7 && d.length <= 15 ? d : '';
};
const firstName = (n) => clean(n, 80).split(' ')[0].toLowerCase();
const normCode = (v) => { const m = String(v || '').toUpperCase().match(/TO-[A-Z0-9]{6}/); return m ? m[0] : ''; };

const same = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
const isAdmin = (req) => !!ADMIN_PASSWORD && same(req.headers['x-admin-key'] || '', ADMIN_PASSWORD);
const isGate = (req) => isAdmin(req) || (!!GATE_PIN && same(req.headers['x-gate-pin'] || '', GATE_PIN));

const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const randomCode = () => 'TO-' + Array.from(crypto.randomBytes(6), (b) => ALPHA[b % ALPHA.length]).join('');
const uniqueCode = async (s) => { for (;;) { const c = randomCode(); if (!(await s.byCode(c))) return c; } };

const passOf = (g) => (g.attending ? { attending: true, name: g.name, code: g.code } : { attending: false, name: g.name });
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- stores ----------
const mongoStore = async (uri) => {
  const { MongoClient } = require('mongodb');
  const client = new MongoClient(uri, { maxPoolSize: 5 });
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || 'wedding');
  const guests = db.collection('guests'), settings = db.collection('settings');
  await guests.createIndex({ phone: 1 }, { unique: true });
  await guests.createIndex({ code: 1 }, { unique: true });
  const P = { projection: { _id: 0 } };
  return {
    byPhone: (phone) => guests.findOne({ phone }, P),
    byCode: (code) => guests.findOne({ code }, P),
    insert: (g) => guests.insertOne({ ...g }),
    update: (code, set) => guests.findOneAndUpdate({ code }, { $set: set }, { returnDocument: 'after', ...P }),
    remove: (code) => guests.deleteOne({ code }),
    all: () => guests.find({}, P).sort({ createdAt: -1 }).toArray(),
    countAttending: () => guests.countDocuments({ attending: true, revoked: { $ne: true } }),
    countCheckedIn: () => guests.countDocuments({ checkedInAt: { $ne: null } }),
    checkIn: (code, now) => guests.findOneAndUpdate({ code, checkedInAt: null }, { $set: { checkedInAt: now } }, { returnDocument: 'after', ...P }),
    search: (q) => { const rx = new RegExp(esc(q), 'i'); return guests.find({ $or: [{ name: rx }, { phone: rx }, { code: rx }] }, P).limit(15).toArray(); },
    wishes: () => guests.find({ note: { $nin: ['', null] }, revoked: { $ne: true } }, P).sort({ createdAt: -1 }).limit(12).toArray(),
    settings: async () => ({ seatLimit: DEFAULT_SEATS, ...((await settings.findOne({ _id: 'main' }, P)) || {}) }),
    setSettings: (o) => settings.updateOne({ _id: 'main' }, { $set: o }, { upsert: true }),
  };
};

const memStore = () => {
  const G = [], S = {};
  const cp = (g) => (g ? { ...g } : null);
  return {
    byPhone: async (phone) => cp(G.find((g) => g.phone === phone)),
    byCode: async (code) => cp(G.find((g) => g.code === code)),
    insert: async (g) => { if (G.some((x) => x.phone === g.phone)) { const e = new Error('dup'); e.code = 11000; throw e; } G.push({ ...g }); },
    update: async (code, set) => { const g = G.find((x) => x.code === code); if (!g) return null; Object.assign(g, set); return cp(g); },
    remove: async (code) => { const i = G.findIndex((x) => x.code === code); if (i >= 0) G.splice(i, 1); },
    all: async () => G.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(cp),
    countAttending: async () => G.filter((g) => g.attending && !g.revoked).length,
    countCheckedIn: async () => G.filter((g) => g.checkedInAt).length,
    checkIn: async (code, now) => { const g = G.find((x) => x.code === code && !x.checkedInAt); if (!g) return null; g.checkedInAt = now; return cp(g); },
    search: async (q) => { const rx = new RegExp(esc(q), 'i'); return G.filter((g) => rx.test(g.name) || rx.test(g.phone) || rx.test(g.code)).slice(0, 15).map(cp); },
    wishes: async () => G.filter((g) => g.note && !g.revoked).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12).map(cp),
    settings: async () => ({ seatLimit: DEFAULT_SEATS, ...S }),
    setSettings: async (o) => { Object.assign(S, o); },
  };
};

const cache = global.__weddingStore || (global.__weddingStore = { p: null });
const store = () => {
  if (!cache.p) {
    const uri = process.env.MONGODB_URI;
    if (!uri && ON_VERCEL) return Promise.reject(new Error('NO_DB'));
    if (!uri) console.warn('No MONGODB_URI: using an in-memory store. Data is lost when the server stops.');
    cache.p = (uri ? mongoStore(uri) : Promise.resolve(memStore())).catch((e) => { cache.p = null; throw e; });
  }
  return cache.p;
};

module.exports = { send, fail, body, clean, normPhone, firstName, normCode, isAdmin, isGate, uniqueCode, passOf, store, ADMIN_PASSWORD, GATE_PIN };
