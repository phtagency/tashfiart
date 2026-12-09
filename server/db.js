const Database = require('better-sqlite3');
const fs = require('node:fs');
const path = require('node:path');

const dataDir = path.resolve(process.env.DATA_DIR || 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, 'gallery.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE IF NOT EXISTS artworks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'অন্যান্য',
    image_url TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS reactions (
    artwork_id INTEGER NOT NULL REFERENCES artworks(id) ON DELETE CASCADE,
    visitor_id TEXT NOT NULL,
    PRIMARY KEY (artwork_id, visitor_id)
  );
  CREATE TABLE IF NOT EXISTS profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL,
    bio TEXT NOT NULL,
    location TEXT NOT NULL DEFAULT ''
  );
`);

const profile = db.prepare('SELECT id FROM profile WHERE id = 1').get();
if (!profile) {
  db.prepare('INSERT INTO profile (id, name, bio, location) VALUES (1, ?, ?, ?)').run(
    'তাশফিয়া', 'রং, রেখা আর গল্পে সাজানো আমার ছোট্ট শিল্পজগতে স্বাগতম। প্রতিটি ছবির পেছনে আছে অনুভূতির একটি নিজস্ব গল্প।', 'বাংলাদেশ'
  );
}
const count = db.prepare('SELECT COUNT(*) AS count FROM artworks').get().count;
if (count === 0) {
  const insert = db.prepare('INSERT INTO artworks (title, description, category, image_url) VALUES (?, ?, ?, ?)');
  const seed = [
    ['নীল আকাশের গল্প', 'জলরঙে আঁকা এক শান্ত বিকেল।', 'জলরং', 'https://images.unsplash.com/photo-1541961017774-22349e4a1262?auto=format&fit=crop&w=1000&q=85'],
    ['রঙের ছন্দ', 'রঙের ভেতর খুঁজে পাওয়া এক টুকরো আনন্দ।', 'অ্যাক্রিলিক', 'https://images.unsplash.com/photo-1549490349-8643362247b5?auto=format&fit=crop&w=1000&q=85'],
    ['প্রকৃতির কাছে', 'প্রকৃতির নীরব সৌন্দর্য থেকে অনুপ্রাণিত।', 'প্রকৃতি', 'https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?auto=format&fit=crop&w=1000&q=85'],
    ['মনের জানালা', 'রেখা আর রঙে মনের কিছু কথা।', 'স্কেচ', 'https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=1000&q=85'],
    ['বসন্তের দিন', 'ফুলের রঙে ভরা বসন্তের এক সকাল।', 'জলরং', 'https://images.unsplash.com/photo-1490750967868-88aa4486c946?auto=format&fit=crop&w=1000&q=85'],
    ['রঙিন অনুভব', 'ক্যানভাসে জেগে থাকা রঙিন অনুভূতি।', 'অ্যাক্রিলিক', 'https://images.unsplash.com/photo-1579783902614-a3fb3927b6a5?auto=format&fit=crop&w=1000&q=85']
  ];
  const seedAll = db.transaction((items) => items.forEach((item) => insert.run(...item)));
  seedAll(seed);
}

module.exports = { db, dataDir };
