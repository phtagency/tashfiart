# তাশফিয়ার আর্ট গ্যালারি

বাংলা ভাষায় নির্মিত responsive art portfolio এবং একক-অ্যাডমিন গ্যালারি। HTML, CSS, vanilla JavaScript, Express ও SQLite ব্যবহার করা হয়েছে।

## চালু করুন

প্রয়োজন: Node.js 20+

```bash
npm install
ADMIN_USERNAME=admin ADMIN_PASSWORD='একটি-শক্তিশালী-পাসওয়ার্ড' JWT_SECRET='কমপক্ষে-৩২-অক্ষরের-এলোমেলো-সিক্রেট' npm start
```

তারপর `http://localhost:3000` খুলুন। অ্যাডমিন ড্যাশবোর্ড: `/admin.html`। পাসওয়ার্ড ও JWT secret অবশ্যই environment variable-এ দিন; এগুলো কোডে বা version control-এ রাখবেন না। অ্যাপ প্রথমবার চালালে `data/gallery.db` তৈরি হবে। আপলোড হওয়া ছবি `data/uploads/`-এ রাখা হবে। production-এ HTTPS ব্যবহার করুন এবং এই ফোল্ডার দুটির backup রাখুন।

অ্যাডমিন ইউজারনেম ও পাসওয়ার্ড `ADMIN_USERNAME` এবং `ADMIN_PASSWORD` থেকে যাচাই হয়—কোনো public registration endpoint নেই। `JWT_SECRET` অনুপস্থিত বা দুর্বল হলে সার্ভার চালু হবে না।

## ফিচার

- ক্যাটাগরি, লাইভ সার্চ, responsive artwork grid এবং lightbox
- visitor-দের জন্য লগইন ছাড়া ভালোবাসা reaction; প্রতি browser-এ একটি reaction
- অ্যাডমিন লগইন, artwork upload/edit/delete এবং profile সম্পাদনা
- SQLite-এ artwork, profile এবং reaction persistence
- image type/size validation, rate-limited login, Helmet security headers

## API

`GET /api/artworks`, `GET /api/profile`, `POST /api/artworks/:id/reactions`, `POST /api/admin/login`, `POST /api/admin/artworks`, `PUT /api/admin/artworks/:id`, `DELETE /api/admin/artworks/:id`, `PUT /api/admin/profile`। অ্যাডমিন route-গুলোর জন্য `Authorization: Bearer <token>` লাগে।
