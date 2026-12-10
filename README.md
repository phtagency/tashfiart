# তাশফিয়ার আর্ট গ্যালারি

বাংলা ভাষায় নির্মিত responsive art portfolio এবং একক-অ্যাডমিন গ্যালারি। HTML, CSS, vanilla JavaScript ও Express-এর সঙ্গে Supabase (Postgres/Auth) এবং Cloudinary ব্যবহার করা হয়েছে। Vercel-এ সার্ভার ও স্থির ফাইল deploy করা যায়; কোনো local database বা স্থায়ী disk storage লাগে না।

## Supabase তৈরি ও সেটআপ

1. Supabase-এ একটি project তৈরি করে **Project URL**, **anon/publishable key** এবং **service_role/secret key** নিন।
2. **SQL Editor**-এ `supabase/schema.sql`-এর সম্পূর্ণ SQL চালান। এতে `profile`, `artworks`, `reactions` টেবিল, প্রয়োজনীয় index/RLS এবং প্রথমবারের profile ও নমুনা artwork তৈরি হবে। Public client-কে কোনো table access দেওয়া হয় না; সার্ভার service-role key ব্যবহার করে।
3. **Authentication → Users** থেকে admin-এর email/password দিয়ে user তৈরি করুন। Public sign-up বন্ধ রাখুন। ওই email-টি `SUPABASE_ADMIN_EMAIL`-এ হুবহু সেট করুন। Login Supabase Auth দিয়ে যাচাই হয় এবং admin API প্রতিটি request-এ access token ও অনুমোদিত email যাচাই করে।
4. `SUPABASE_SERVICE_ROLE_KEY`/secret key কখনো `public/` ফাইলে, client JavaScript, Git বা Vercel-এর `NEXT_PUBLIC_*` ধরনের variable-এ দেবেন না।

## Cloudinary

Cloudinary account-এর **Cloud name**, **API key**, **API secret** নিন এবং নিচের `CLOUDINARY_*` variables সেট করুন। Cloudinary-তে একটি **signed upload preset** তৈরি করে JPG/PNG/WEBP/GIF অনুমোদন এবং সর্বোচ্চ file size 8 MB নির্ধারণ করুন; preset-এর নাম `CLOUDINARY_UPLOAD_PRESET`-এ দিন। Admin-এর access token যাচাই করে server স্বল্পমেয়াদি upload signature দেয়, তারপর browser ছবিটি Cloudinary-তে পাঠায়। এতে secret browser-এ যায় না এবং Vercel-এর request-body সীমা এড়িয়ে 8 MB image upload করা যায়। Server Cloudinary asset যাচাই করে database-এ HTTPS URL ও `public_id` রাখে। কোনো artwork মুছলে বা Cloudinary image বদলালে পুরনো image-ও মুছতে চেষ্টা করা হয়।

Admin চাইলে upload না করে HTTPS image URL-ও দিতে পারেন।

## লোকাল চালানো

প্রয়োজন: Node.js 22+

```bash
npm install
```

```powershell
Copy-Item .env.example .env
```

`.env`-এ নিজের project-এর মান বসিয়ে চালান:

```bash
npm start
```

`http://localhost:3000` এবং admin dashboard `/admin.html`-এ খুলুন। Development-এর জন্য `npm run dev` ব্যবহার করা যায়। `.env` Git-এ commit করবেন না।

## Vercel-এ deploy

1. Repository-টি Vercel-এ import করে Project Settings → General → Node.js Version-এ Node.js 22 নির্বাচন করুন।
2. Vercel project-এর **Settings → Environment Variables**-এ `.env.example`-এ থাকা সব Supabase ও Cloudinary variable যোগ করুন; `PORT` দরকার নেই। Production, Preview এবং Development-এর জন্য প্রয়োজনমতো আলাদা করে যোগ করুন।
3. `main` branch deploy করুন। `vercel.json` API request-গুলো Express serverless function-এ পাঠায়; `public/` assets function bundle-এ অন্তর্ভুক্ত।
4. Deploy শেষে `/` এবং `/admin.html` খুলে gallery ও admin login যাচাই করুন।

## cPanel-এ deploy

1. **Setup Node.js App**-এ Node.js 22 নির্বাচন করে Application Root `repositories/tashfiart` এবং startup file `server/index.js` দিন। Application Root হবে `/home/mobilefixerltd/repositories/tashfiart`—এটি cPanel Git checkout directory-এর সঙ্গেই মিলবে। Node app এখানে শুধু API চালাবে।
2. Node.js App-এর environment-এ Supabase ও Cloudinary variables ছাড়াও `SERVE_STATIC=false` এবং `FRONTEND_ORIGINS=https://আপনার-frontend-domain` দিন। একাধিক frontend origin হলে comma দিয়ে আলাদা করুন; origin-এ scheme/port থাকবে, path থাকবে না। **Run NPM Install** চালান, তারপর app restart করুন।
3. Git Version Control-এ `main` branch pull করুন এবং **Deploy HEAD Commit** দিন। Code ইতিমধ্যে Application Root-এ checkout হওয়ায় `.cpanel.yml` শুধু Passenger restart trigger করে; app-এর `.env` বা `node_modules`-এ হাত দেয় না।
4. এই repository-র `public/` ফোল্ডারের **ভেতরের ফাইল ও ফোল্ডারগুলো** (যেমন `index.html`, `admin.html`, `css/`, `js/`) আলাদা static website-এর document root-এ upload করুন। `.env` কখনো সেখানে দেবেন না। Upload করার পর সেই static copy-র `js/config.js` খুলে `window.TASHFI_API_BASE_URL`-কে cPanel Node app-এর Application URL-এ সেট করুন, যেমন `https://api.example.com` (শেষে `/` দেবেন না)। Frontend ও API আলাদা origin হলে `FRONTEND_ORIGINS`-এ frontend-এর exact origin দিন।
5. Supabase schema ও admin user প্রস্তুত আছে নিশ্চিত করে static frontend URL এবং admin URL `/admin.html` পরীক্ষা করুন। Static frontend-এর ফাইল update করতে `public/` আবার upload করুন; backend update করতে Git Version Control থেকে deploy করুন।

## বিদ্যমান local data

SQLite database ও uploaded images repository-তে ছিল না, তাই সেগুলো স্বয়ংক্রিয়ভাবে migrate হয় না। পুরনো `data/gallery.db` থেকে artworks/profile export করে schema-র columns অনুযায়ী Supabase-এ import করুন; local upload থাকলে Cloudinary-তে upload করে প্রতিটি artwork-এর `image_url` ও `image_public_id` সংরক্ষণ করুন। নতুন setup-এর জন্য schema নমুনা artwork দিয়ে শুরু হয়।

## ফিচার ও API

- ক্যাটাগরি, লাইভ সার্চ, responsive artwork grid, lightbox এবং visitor reaction
- Supabase Auth-ভিত্তিক admin login; artwork ও profile Supabase Postgres-এ সংরক্ষিত
- Cloudinary image hosting, login rate limit, Helmet security headers
- API: `GET /api/artworks`, `GET /api/profile`, `POST /api/artworks/:id/reactions`, `POST /api/admin/login`, `GET/POST /api/admin/artworks`, `PUT/DELETE /api/admin/artworks/:id`, `PUT /api/admin/profile`
- Admin API-তে `Authorization: Bearer <Supabase access token>` লাগে।
