(() => {
  const grid = document.querySelector('#gallery-grid');
  if (!grid) return;
  const filters = document.querySelector('#category-filters');
  const search = document.querySelector('#search-input');
  const dialog = document.querySelector('#lightbox');
  let artworks = [];
  let visible = [];
  let currentIndex = 0;
  const esc = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

  function renderFilters() {
    const categories = [...new Set(artworks.map((item) => item.category).filter(Boolean))];
    filters.innerHTML = ['সব', ...categories].map((category, index) => `<button class="filter-chip${index === 0 ? ' active' : ''}" data-category="${esc(category)}" aria-pressed="${index === 0}">${index === 0 ? 'সব কাজ' : esc(category)}</button>`).join('');
  }
  function render() {
    const category = filters.querySelector('.active')?.dataset.category || 'সব';
    const query = search.value.trim().toLocaleLowerCase('bn');
    visible = artworks.filter((item) => (category === 'সব' || item.category === category) && `${item.title} ${item.description} ${item.category}`.toLocaleLowerCase('bn').includes(query));
    if (!visible.length) { grid.innerHTML = '<p class="empty-state">এই খোঁজে কোনো শিল্পকর্ম পাওয়া যায়নি।</p>'; return; }
    grid.innerHTML = visible.map((item, index) => `<article class="art-card" data-index="${index}" tabindex="0" aria-label="${esc(item.title)} — বিস্তারিত দেখুন"><img src="${esc(item.image_url)}" alt="${esc(item.title)}" loading="lazy"><div class="art-meta"><h3>${esc(item.title)}</h3><span class="art-category">${esc(item.category)}</span></div><button class="love-button${item.liked ? ' loved' : ''}" data-love="${item.id}" aria-label="${item.liked ? 'ভালোবাসা সরান' : 'ভালোবাসা দিন'}" aria-pressed="${Boolean(item.liked)}">${item.liked ? '♥' : '♡'} ${item.likes || 0}</button></article>`).join('');
  }
  function openLightbox(index) {
    currentIndex = index;
    const item = visible[currentIndex];
    if (!item) return;
    document.querySelector('#lightbox-image').src = item.image_url;
    document.querySelector('#lightbox-image').alt = item.title;
    document.querySelector('#lightbox-title').textContent = item.title;
    document.querySelector('#lightbox-description').textContent = item.description || '';
    document.querySelector('#lightbox-category').textContent = item.category;
    dialog.showModal();
  }
  filters.addEventListener('click', (event) => {
    const button = event.target.closest('[data-category]');
    if (!button) return;
    filters.querySelectorAll('.filter-chip').forEach((chip) => { chip.classList.toggle('active', chip === button); chip.setAttribute('aria-pressed', chip === button); });
    render();
  });
  search.addEventListener('input', render);
  grid.addEventListener('click', async (event) => {
    const love = event.target.closest('[data-love]');
    if (love) {
      event.stopPropagation(); love.disabled = true;
      try {
        const result = await TashfiAPI.react(love.dataset.love);
        const item = artworks.find((art) => art.id === Number(love.dataset.love));
        if (item) { item.liked = result.liked; item.likes = result.likes; render(); }
      } catch { love.disabled = false; }
      return;
    }
    const card = event.target.closest('.art-card');
    if (card) openLightbox(Number(card.dataset.index));
  });
  grid.addEventListener('keydown', (event) => { const card = event.target.closest('.art-card'); if (card && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openLightbox(Number(card.dataset.index)); } });
  document.querySelector('.lightbox-close').addEventListener('click', () => dialog.close());
  document.querySelector('.lightbox-prev').addEventListener('click', () => openLightbox((currentIndex - 1 + visible.length) % visible.length));
  document.querySelector('.lightbox-next').addEventListener('click', () => openLightbox((currentIndex + 1) % visible.length));
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  document.addEventListener('keydown', (event) => { if (!dialog.open) return; if (event.key === 'ArrowRight') openLightbox((currentIndex + 1) % visible.length); if (event.key === 'ArrowLeft') openLightbox((currentIndex - 1 + visible.length) % visible.length); });

  Promise.all([TashfiAPI.artworks, TashfiAPI.profile]).then(([items, profile]) => {
    artworks = items;
    renderFilters(); render();
    document.querySelector('#hero-name').textContent = profile.name;
    document.querySelector('#hero-bio').textContent = profile.bio;
    document.querySelector('#about-name').textContent = profile.name;
    document.querySelector('#about-bio').textContent = profile.bio;
    document.querySelector('#about-location').textContent = profile.location || '';
    document.title = `${profile.name}র শিল্পজগৎ`;
  }).catch(() => { grid.innerHTML = '<p class="empty-state">গ্যালারি লোড করা যায়নি। পরে আবার চেষ্টা করুন।</p>'; });
})();
