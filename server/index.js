const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { db, dataDir } = require('./db');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const JWT_SECRET = process.env.JWT_SECRET;
if (!ADMIN_USERNAME || !ADMIN_PASSWORD || !JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('Set ADMIN_USERNAME, ADMIN_PASSWORD, and a JWT_SECRET of at least 32 characters.');
  process.exit(1);
}

const uploadsDir = path.join(dataDir, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-origin' } }));
app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(uploadsDir, { maxAge: '1d', immutable: false }));
app.use(express.static(path.resolve('public')));

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false, message: { error: 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।' } });
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
});
const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
    if (!allowed[file.mimetype]) return cb(new Error('শুধু JPG, PNG, WEBP বা GIF ছবি আপলোড করুন।'));
    file.safeExtension = allowed[file.mimetype];
    cb(null, true);
  }
});
function adminOnly(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  try {
    if (!token) throw new Error('missing token');
    req.admin = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    next();
  } catch {
    res.status(401).json({ error: 'সেশন শেষ হয়েছে। আবার লগইন করুন।' });
  }
}
function text(value, max) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function artworkRow(row, visitorId = '') {
  return { ...row, likes: db.prepare('SELECT COUNT(*) AS count FROM reactions WHERE artwork_id = ?').get(row.id).count,
    liked: visitorId ? Boolean(db.prepare('SELECT 1 FROM reactions WHERE artwork_id = ? AND visitor_id = ?').get(row.id, visitorId)) : false };
}

app.get('/api/artworks', (req, res) => {
  const visitorId = typeof req.query.visitorId === 'string' && /^[a-f0-9-]{16,64}$/i.test(req.query.visitorId) ? req.query.visitorId : '';
  const rows = db.prepare('SELECT * FROM artworks ORDER BY datetime(created_at) DESC, id DESC').all();
  res.json(rows.map((row) => artworkRow(row, visitorId)));
});
app.get('/api/profile', (_req, res) => res.json(db.prepare('SELECT name, bio, location FROM profile WHERE id = 1').get()));
app.post('/api/artworks/:id/reactions', (req, res) => {
  const id = Number(req.params.id);
  const visitorId = typeof req.body?.visitorId === 'string' && /^[a-f0-9-]{16,64}$/i.test(req.body.visitorId) ? req.body.visitorId : '';
  if (!Number.isSafeInteger(id) || !visitorId) return res.status(400).json({ error: 'অনুরোধটি সঠিক নয়।' });
  if (!db.prepare('SELECT id FROM artworks WHERE id = ?').get(id)) return res.status(404).json({ error: 'কাজটি পাওয়া যায়নি।' });
  const exists = db.prepare('SELECT 1 FROM reactions WHERE artwork_id = ? AND visitor_id = ?').get(id, visitorId);
  if (exists) db.prepare('DELETE FROM reactions WHERE artwork_id = ? AND visitor_id = ?').run(id, visitorId);
  else db.prepare('INSERT INTO reactions (artwork_id, visitor_id) VALUES (?, ?)').run(id, visitorId);
  res.json({ liked: !exists, likes: db.prepare('SELECT COUNT(*) AS count FROM reactions WHERE artwork_id = ?').get(id).count });
});
app.post('/api/admin/login', loginLimiter, (req, res) => {
  const username = text(req.body?.username, 100);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const userOk = crypto.timingSafeEqual(Buffer.from(username.padEnd(256).slice(0, 256)), Buffer.from(ADMIN_USERNAME.padEnd(256).slice(0, 256)));
  const passOk = crypto.timingSafeEqual(Buffer.from(password.padEnd(256).slice(0, 256)), Buffer.from(ADMIN_PASSWORD.padEnd(256).slice(0, 256))) && password.length === ADMIN_PASSWORD.length;
  if (!userOk || !passOk) return res.status(401).json({ error: 'ইউজারনেম অথবা পাসওয়ার্ড সঠিক নয়।' });
  const token = jwt.sign({ role: 'admin' }, JWT_SECRET, { algorithm: 'HS256', expiresIn: '8h' });
  res.json({ token });
});
app.get('/api/admin/artworks', adminOnly, (_req, res) => {
  res.json(db.prepare('SELECT * FROM artworks ORDER BY datetime(created_at) DESC, id DESC').all().map((row) => artworkRow(row)));
});
app.post('/api/admin/artworks', adminOnly, upload.single('image'), (req, res) => {
  const { title, description, category } = req.body;
  const imageUrl = req.file ? `/uploads/${req.file.filename}` : text(req.body.image_url, 1000);
  if (!text(title, 120) || !imageUrl || (!req.file && !/^https:\/\//i.test(imageUrl))) return res.status(400).json({ error: 'শিরোনাম ও একটি ছবি আবশ্যক।' });
  const result = db.prepare('INSERT INTO artworks (title, description, category, image_url) VALUES (?, ?, ?, ?)').run(text(title, 120), text(description, 1000), text(category, 40) || 'অন্যান্য', imageUrl);
  res.status(201).json(artworkRow(db.prepare('SELECT * FROM artworks WHERE id = ?').get(result.lastInsertRowid)));
});
app.put('/api/admin/artworks/:id', adminOnly, upload.single('image'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM artworks WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'কাজটি পাওয়া যায়নি।' });
  const title = text(req.body.title, 120);
  if (!title) return res.status(400).json({ error: 'শিরোনাম আবশ্যক।' });
  const imageUrl = req.file ? `/uploads/${req.file.filename}` : text(req.body.image_url, 1000) || existing.image_url;
  db.prepare('UPDATE artworks SET title = ?, description = ?, category = ?, image_url = ? WHERE id = ?')
    .run(title, text(req.body.description, 1000), text(req.body.category, 40) || 'অন্যান্য', imageUrl, id);
  res.json(artworkRow(db.prepare('SELECT * FROM artworks WHERE id = ?').get(id)));
});
app.delete('/api/admin/artworks/:id', adminOnly, (req, res) => {
  const id = Number(req.params.id);
  const item = db.prepare('SELECT image_url FROM artworks WHERE id = ?').get(id);
  if (!item) return res.status(404).json({ error: 'কাজটি পাওয়া যায়নি।' });
  db.prepare('DELETE FROM artworks WHERE id = ?').run(id);
  if (item.image_url.startsWith('/uploads/')) fs.promises.unlink(path.join(uploadsDir, path.basename(item.image_url))).catch(() => {});
  res.status(204).end();
});
app.put('/api/admin/profile', adminOnly, (req, res) => {
  const name = text(req.body?.name, 100);
  const bio = text(req.body?.bio, 1000);
  if (!name || !bio) return res.status(400).json({ error: 'নাম ও পরিচিতি পূরণ করুন।' });
  const profile = { name, bio, location: text(req.body?.location, 100) };
  db.prepare('UPDATE profile SET name = ?, bio = ?, location = ? WHERE id = 1').run(profile.name, profile.bio, profile.location);
  res.json(profile);
});
app.use((err, _req, res, _next) => {
  const status = err instanceof multer.MulterError ? 400 : 400;
  res.status(status).json({ error: err.message || 'অনুরোধটি সম্পন্ন করা যায়নি।' });
});
app.listen(PORT, () => console.log(`তাশফিয়ার গ্যালারি চলছে: http://localhost:${PORT}`));
