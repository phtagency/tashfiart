require('dotenv').config();

const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const { createClient } = require('@supabase/supabase-js');
const path = require('node:path');
const { supabase, adminEmail } = require('./db');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const publicKey = process.env.SUPABASE_ANON_KEY;
const allowedOrigins = new Set((process.env.FRONTEND_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
  .map((origin) => {
    try {
      return new URL(origin).origin;
    } catch {
      throw new Error(`Invalid frontend origin in FRONTEND_ORIGINS: ${origin}`);
    }
  }));
const cloudinaryConfig = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'CLOUDINARY_UPLOAD_PRESET'];
const missingCloudinary = cloudinaryConfig.filter((name) => !process.env[name]);
if (missingCloudinary.length) {
  throw new Error(`Missing required environment variables: ${missingCloudinary.join(', ')}`);
}

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true
});

const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const allowedFormats = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
const cloudinaryFolder = 'tashfiart/artworks';
const maxImageSize = 8 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxImageSize, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!allowedTypes.has(file.mimetype)) {
      return callback(Object.assign(new Error('শুধু JPG, PNG, WEBP বা GIF ছবি আপলোড করুন।'), { status: 400 }));
    }
    callback(null, true);
  }
});

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    directives: {
      ...helmet.contentSecurityPolicy.getDefaultDirectives(),
      'img-src': ["'self'", 'data:', 'https:'],
      'connect-src': ["'self'", 'https://api.cloudinary.com']
    }
  }
}));
app.use(express.json({ limit: '1mb' }));
if (process.env.SERVE_STATIC !== 'false') {
  app.use(express.static(path.resolve(__dirname, '../public')));
}
app.use((req, res, next) => {
  const origin = req.get('Origin');
  if (!origin) return next();
  const requestOrigin = `${req.protocol}://${req.get('host')}`;
  if (!allowedOrigins.has(origin) && origin !== requestOrigin) {
    return res.status(403).json({ error: 'এই উৎস থেকে API ব্যবহারের অনুমতি নেই।' });
  }

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Access-Token');
    res.setHeader('Access-Control-Max-Age', '86400');
    return res.status(204).end();
  }
  next();
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।' }
});

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function text(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function databaseResult(result) {
  if (result.error) throw result.error;
  return result.data;
}

function artworkRow(row, likedIds = new Set()) {
  const { reactions = [], ...artwork } = row;
  return {
    ...artwork,
    likes: Number(reactions[0]?.count || 0),
    liked: likedIds.has(row.id)
  };
}

async function getArtworks(visitorId = '') {
  const rows = databaseResult(await supabase
    .from('artworks')
    .select('*, reactions(count)')
    .order('created_at', { ascending: false })
    .order('id', { ascending: false }));
  let likedIds = new Set();
  if (visitorId && rows.length) {
    const reactions = databaseResult(await supabase
      .from('reactions')
      .select('artwork_id')
      .eq('visitor_id', visitorId)
      .in('artwork_id', rows.map((row) => row.id)));
    likedIds = new Set(reactions.map((reaction) => reaction.artwork_id));
  }
  return rows.map((row) => artworkRow(row, likedIds));
}

async function getArtwork(id) {
  const row = databaseResult(await supabase
    .from('artworks')
    .select('*, reactions(count)')
    .eq('id', id)
    .single());
  return artworkRow(row);
}

function uploadImage(buffer) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: cloudinaryFolder, upload_preset: process.env.CLOUDINARY_UPLOAD_PRESET, resource_type: 'image' },
      (error, result) => {
        if (error) {
          console.error('Cloudinary upload failed:', error);
          return reject(Object.assign(new Error('ছবি আপলোড করা যায়নি।'), { status: 502 }));
        }
        resolve({ image_url: result.secure_url, image_public_id: result.public_id });
      }
    );
    stream.end(buffer);
  });
}

async function deleteCloudinaryImage(publicId) {
  if (!publicId) return;
  try {
    const result = await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
    if (result.result !== 'ok' && result.result !== 'not found') {
      console.error(`Cloudinary cleanup was not confirmed for ${publicId}: ${result.result}`);
    }
  } catch (error) {
    console.error(`Cloudinary cleanup failed for ${publicId}:`, error);
  }
}

async function resolveImage(file, imageUrlValue, imagePublicIdValue) {
  if (file) return uploadImage(file.buffer);

  const imageUrl = text(imageUrlValue, 1000);
  const publicId = text(imagePublicIdValue, 255);
  if (!publicId) {
    if (!/^https:\/\//i.test(imageUrl)) {
      throw Object.assign(new Error('শিরোনাম ও একটি HTTPS ছবি আবশ্যক।'), { status: 400 });
    }
    return { image_url: imageUrl, image_public_id: null };
  }

  if (!publicId.startsWith(`${cloudinaryFolder}/`) || !/^https:\/\//i.test(imageUrl)) {
    throw Object.assign(new Error('ছবির তথ্য সঠিক নয়।'), { status: 400 });
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(imageUrl);
  } catch {
    throw Object.assign(new Error('ছবির তথ্য সঠিক নয়।'), { status: 400 });
  }
  if (!parsedUrl.hostname.endsWith('.cloudinary.com')) {
    throw Object.assign(new Error('ছবির তথ্য সঠিক নয়।'), { status: 400 });
  }
  let resource;
  try {
    resource = await cloudinary.api.resource(publicId, { resource_type: 'image' });
  } catch (error) {
    console.error('Cloudinary image verification failed:', error);
    const status = error.http_code === 404 ? 400 : 502;
    throw Object.assign(new Error('Cloudinary ছবিটি যাচাই করা যায়নি।'), { status });
  }
  if (resource.secure_url !== imageUrl || resource.bytes > maxImageSize || !allowedFormats.has(resource.format)) {
    await deleteCloudinaryImage(publicId);
    throw Object.assign(new Error('ছবির ধরন বা আকার গ্রহণযোগ্য নয়।'), { status: 400 });
  }
  return { image_url: resource.secure_url, image_public_id: resource.public_id };
}

const adminCookie = 'tashfiart_admin';

function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (key !== name) continue;
    try {
      return decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      return '';
    }
  }
  return '';
}

function cookieFlags(req) {
  const secure = req.secure || req.get('x-forwarded-proto') === 'https';
  return `Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

function setAdminCookie(req, res, token) {
  res.append('Set-Cookie', `${adminCookie}=${encodeURIComponent(token)}; ${cookieFlags(req)}; Max-Age=3600`);
}

function clearAdminCookie(req, res) {
  res.append('Set-Cookie', `${adminCookie}=; ${cookieFlags(req)}; Max-Age=0`);
}

function readAccessToken(req) {
  const cookieToken = readCookie(req, adminCookie);
  if (cookieToken) return cookieToken;
  const header = req.headers.authorization || req.headers['x-access-token'] || '';
  return String(header).replace(/^Bearer\s+/i, '').trim();
}

const adminOnly = asyncRoute(async (req, res, next) => {
  const token = readAccessToken(req);
  if (!token) return res.status(401).json({ error: 'সেশন শেষ হয়েছে। আবার লগইন করুন।' });

  const { data, error } = await supabase.auth.getUser(token);
  if (error) {
    if (error.status === 401 || error.status === 403) {
      return res.status(401).json({ error: 'সেশন শেষ হয়েছে। আবার লগইন করুন।' });
    }
    throw error;
  }
  if (data.user?.email?.trim().toLowerCase() !== adminEmail) {
    return res.status(403).json({ error: 'এই প্যানেল ব্যবহারের অনুমতি নেই।' });
  }
  req.admin = data.user;
  next();
});

app.get('/api/artworks', asyncRoute(async (req, res) => {
  const visitorId = typeof req.query.visitorId === 'string' && /^[a-f0-9-]{16,64}$/i.test(req.query.visitorId)
    ? req.query.visitorId
    : '';
  res.json(await getArtworks(visitorId));
}));

app.get('/api/profile', asyncRoute(async (_req, res) => {
  const profile = databaseResult(await supabase
    .from('profile')
    .select('name, bio, location')
    .eq('id', 1)
    .single());
  res.json(profile);
}));

app.post('/api/artworks/:id/reactions', asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const visitorId = typeof req.body?.visitorId === 'string' && /^[a-f0-9-]{16,64}$/i.test(req.body.visitorId)
    ? req.body.visitorId
    : '';
  if (!Number.isSafeInteger(id) || id < 1 || !visitorId) {
    return res.status(400).json({ error: 'অনুরোধটি সঠিক নয়।' });
  }
  const artwork = await supabase.from('artworks').select('id').eq('id', id).maybeSingle();
  if (artwork.error) throw artwork.error;
  if (!artwork.data) return res.status(404).json({ error: 'কাজটি পাওয়া যায়নি।' });

  const existing = await supabase.from('reactions').select('artwork_id').eq('artwork_id', id).eq('visitor_id', visitorId).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) {
    databaseResult(await supabase.from('reactions').delete().eq('artwork_id', id).eq('visitor_id', visitorId));
  } else {
    databaseResult(await supabase.from('reactions').insert({ artwork_id: id, visitor_id: visitorId }));
  }
  const count = await supabase.from('reactions').select('artwork_id', { count: 'exact', head: true }).eq('artwork_id', id);
  if (count.error) throw count.error;
  res.json({ liked: !existing.data, likes: count.count });
}));

app.post('/api/admin/login', loginLimiter, asyncRoute(async (req, res) => {
  const email = text(req.body?.email, 320).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) return res.status(400).json({ error: 'ইমেইল ও পাসওয়ার্ড দিন।' });
  const authClient = createClient(process.env.SUPABASE_URL, publicKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.status === 400 || error.status === 401) {
      return res.status(401).json({ error: 'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।' });
    }
    throw error;
  }
  if (data.user?.email?.trim().toLowerCase() !== adminEmail) {
    return res.status(403).json({ error: 'এই প্যানেল ব্যবহারের অনুমতি নেই।' });
  }
  if (!data.session) return res.status(401).json({ error: 'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।' });
  setAdminCookie(req, res, data.session.access_token);
  res.json({ token: data.session.access_token });
}));

app.post('/api/admin/logout', (req, res) => {
  clearAdminCookie(req, res);
  res.status(204).end();
});

app.get('/api/admin/session', adminOnly, (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/admin/cloudinary-signature', adminOnly, (_req, res) => {
  const timestamp = Math.floor(Date.now() / 1000);
  const params = {
    timestamp,
    folder: cloudinaryFolder,
    public_id_prefix: cloudinaryFolder,
    upload_preset: process.env.CLOUDINARY_UPLOAD_PRESET
  };
  res.json({
    ...params,
    signature: cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET),
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY
  });
});

app.get('/api/admin/artworks', adminOnly, asyncRoute(async (_req, res) => {
  res.json(await getArtworks());
}));

app.post('/api/admin/artworks', adminOnly, upload.single('image'), asyncRoute(async (req, res) => {
  const title = text(req.body.title, 120);
  if (!title) return res.status(400).json({ error: 'শিরোনাম ও একটি ছবি আবশ্যক।' });
  const image = await resolveImage(req.file, req.body.image_url, req.body.image_public_id);
  const result = await supabase.from('artworks').insert({
    title,
    description: text(req.body.description, 1000),
    category: text(req.body.category, 40) || 'অন্যান্য',
    ...image
  }).select('id').single();
  if (result.error) {
    if (image.image_public_id) await deleteCloudinaryImage(image.image_public_id);
    throw result.error;
  }
  res.status(201).json(await getArtwork(result.data.id));
}));

app.put('/api/admin/artworks/:id', adminOnly, upload.single('image'), asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'অনুরোধটি সঠিক নয়।' });
  const existingResult = await supabase.from('artworks').select('*').eq('id', id).maybeSingle();
  if (existingResult.error) throw existingResult.error;
  const existing = existingResult.data;
  if (!existing) return res.status(404).json({ error: 'কাজটি পাওয়া যায়নি।' });
  const title = text(req.body.title, 120);
  if (!title) return res.status(400).json({ error: 'শিরোনাম আবশ্যক।' });

  const imageChanged = Boolean(req.file || req.body.image_public_id || req.body.image_url);
  const image = imageChanged
    ? await resolveImage(req.file, req.body.image_url, req.body.image_public_id)
    : { image_url: existing.image_url, image_public_id: existing.image_public_id };
  const update = await supabase.from('artworks').update({
    title,
    description: text(req.body.description, 1000),
    category: text(req.body.category, 40) || 'অন্যান্য',
    ...image
  }).eq('id', id);
  if (update.error) {
    if (image.image_public_id !== existing.image_public_id) await deleteCloudinaryImage(image.image_public_id);
    throw update.error;
  }
  if (image.image_public_id !== existing.image_public_id) {
    await deleteCloudinaryImage(existing.image_public_id);
  }
  res.json(await getArtwork(id));
}));

app.delete('/api/admin/artworks/:id', adminOnly, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'অনুরোধটি সঠিক নয়।' });
  const existing = await supabase.from('artworks').select('image_public_id').eq('id', id).maybeSingle();
  if (existing.error) throw existing.error;
  if (!existing.data) return res.status(404).json({ error: 'কাজটি পাওয়া যায়নি।' });
  const deleted = await supabase.from('artworks').delete().eq('id', id);
  if (deleted.error) throw deleted.error;
  await deleteCloudinaryImage(existing.data.image_public_id);
  res.status(204).end();
}));

app.put('/api/admin/profile', adminOnly, asyncRoute(async (req, res) => {
  const name = text(req.body?.name, 100);
  const bio = text(req.body?.bio, 1000);
  if (!name || !bio) return res.status(400).json({ error: 'নাম ও পরিচিতি পূরণ করুন।' });
  const profile = { name, bio, location: text(req.body?.location, 100) };
  const result = await supabase.from('profile').update(profile).eq('id', 1).select('name, bio, location').single();
  res.json(databaseResult(result));
}));

app.use((err, _req, res, _next) => {
  const status = err instanceof multer.MulterError ? 400 : err.status || 500;
  if (status >= 500) console.error('Request failed:', err);
  res.status(status).json({
    error: status >= 500 ? 'অনুরোধটি সম্পন্ন করা যায়নি। পরে আবার চেষ্টা করুন।' : err.message || 'অনুরোধটি সম্পন্ন করা যায়নি।'
  });
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`তাসফিয়ার গ্যালারি চলছে: http://localhost:${PORT}`));
}

module.exports = app;
