(() => {
  const loginPanel = document.querySelector('#login-panel');
  const dashboard = document.querySelector('#dashboard');
  const loginForm = document.querySelector('#login-form');
  const artworkForm = document.querySelector('#artwork-form');
  const list = document.querySelector('#admin-artwork-list');
  const toast = document.querySelector('#toast');
  let artworks = [];
  const esc = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  function notify(message) { toast.textContent = message; toast.classList.add('visible'); setTimeout(() => toast.classList.remove('visible'), 2600); }
  function showDashboard() { loginPanel.classList.add('hidden'); dashboard.classList.remove('hidden'); loadDashboard(); }
  async function loadDashboard() {
    try {
      [artworks, profile] = await Promise.all([TashfiAPI.adminArtworks(), TashfiAPI.profile]);
      renderList();
      const form = document.querySelector('#profile-form');
      form.elements.name.value = profile.name || '';
      form.elements.bio.value = profile.bio || '';
      form.elements.location.value = profile.location || '';
    } catch (error) {
      TashfiAPI.clearToken(); dashboard.classList.add('hidden'); loginPanel.classList.remove('hidden');
      document.querySelector('#login-error').textContent = error.message;
    }
  }
  function renderList() {
    document.querySelector('#artwork-count').textContent = `${artworks.length}টি কাজ`;
    list.innerHTML = artworks.length ? artworks.map((item) => `<article class="admin-art-row"><img src="${esc(item.image_url)}" alt=""><div><h3>${esc(item.title)}</h3><p>${esc(item.category)} · ♥ ${item.likes || 0}</p></div><div class="admin-art-actions"><button type="button" data-edit="${item.id}">সম্পাদনা</button><button type="button" class="delete-button" data-delete="${item.id}">মুছুন</button></div></article>`).join('') : '<p class="empty-state">এখনও কোনো কাজ যোগ করা হয়নি।</p>';
  }
  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const errorEl = document.querySelector('#login-error'); errorEl.textContent = '';
    try { const result = await TashfiAPI.login({ email: loginForm.elements.email.value, password: loginForm.elements.password.value }); TashfiAPI.setToken(result.token); loginForm.reset(); showDashboard(); }
    catch (error) { errorEl.textContent = error.message; }
  });
  document.querySelector('#logout-button').addEventListener('click', async () => { await TashfiAPI.logout(); dashboard.classList.add('hidden'); loginPanel.classList.remove('hidden'); });
  document.querySelectorAll('.admin-tab').forEach((button) => button.addEventListener('click', () => {
    document.querySelectorAll('.admin-tab').forEach((tab) => tab.classList.toggle('active', tab === button));
    document.querySelectorAll('.admin-panel').forEach((panel) => panel.classList.toggle('hidden', panel.id !== button.dataset.panel));
  }));
  artworkForm.elements.image.addEventListener('change', () => {
    const file = artworkForm.elements.image.files[0]; const wrap = document.querySelector('#image-preview-wrap');
    if (!file) { wrap.classList.add('hidden'); return; }
    document.querySelector('#image-preview').src = URL.createObjectURL(file); wrap.classList.remove('hidden');
    artworkForm.elements.image_url.value = ''; artworkForm.elements.image_public_id.value = '';
  });
  artworkForm.elements.image_url.addEventListener('input', () => {
    if (artworkForm.elements.image_url.value) {
      artworkForm.elements.image.value = ''; artworkForm.elements.image_public_id.value = '';
    }
  });
  artworkForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const errorEl = document.querySelector('#artwork-error'); errorEl.textContent = '';
    const formData = new FormData(artworkForm);
    const id = formData.get('id');
    const imageFile = formData.get('image');
    formData.delete('image');
    try {
      if (imageFile.size) {
        if (imageFile.size > 8 * 1024 * 1024) throw new Error('ছবির আকার সর্বোচ্চ ৮ এমবি হতে পারে।');
        const image = await TashfiAPI.uploadImage(imageFile);
        formData.set('image_url', image.image_url);
        formData.set('image_public_id', image.image_public_id);
      }
      await TashfiAPI.saveArtwork(id, formData);
      artworkForm.reset(); document.querySelector('#image-preview-wrap').classList.add('hidden');
      artworkForm.elements.id.value = ''; document.querySelector('#artwork-form-title').textContent = 'নতুন কাজ যোগ করুন';
      document.querySelector('#save-artwork').innerHTML = 'কাজ যোগ করুন <span>→</span>';
      document.querySelector('#cancel-edit').classList.add('hidden');
      await loadDashboard(); notify(id ? 'শিল্পকর্মটি হালনাগাদ হয়েছে।' : 'নতুন শিল্পকর্ম যোগ হয়েছে।');
    } catch (error) { errorEl.textContent = error.message; }
  });
  document.querySelector('#cancel-edit').addEventListener('click', () => {
    artworkForm.reset(); artworkForm.elements.id.value = ''; document.querySelector('#artwork-form-title').textContent = 'নতুন কাজ যোগ করুন';
    document.querySelector('#save-artwork').innerHTML = 'কাজ যোগ করুন <span>→</span>';
    document.querySelector('#cancel-edit').classList.add('hidden'); document.querySelector('#image-preview-wrap').classList.add('hidden');
  });
  list.addEventListener('click', async (event) => {
    const edit = event.target.closest('[data-edit]');
    if (edit) {
      const item = artworks.find((art) => art.id === Number(edit.dataset.edit)); if (!item) return;
      artworkForm.elements.id.value = item.id; artworkForm.elements.title.value = item.title;
      artworkForm.elements.description.value = item.description || ''; artworkForm.elements.category.value = item.category || '';
      artworkForm.elements.image_url.value = item.image_url;
      artworkForm.elements.image_public_id.value = item.image_public_id || '';
      document.querySelector('#artwork-form-title').textContent = 'শিল্পকর্ম সম্পাদনা';
      document.querySelector('#save-artwork').innerHTML = 'পরিবর্তন সংরক্ষণ করুন <span>→</span>';
      document.querySelector('#cancel-edit').classList.remove('hidden'); artworkForm.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    const del = event.target.closest('[data-delete]');
    if (del) {
      const item = artworks.find((art) => art.id === Number(del.dataset.delete));
      if (!item || !confirm(`“${item.title}” মুছে ফেলতে চান?`)) return;
      try { await TashfiAPI.deleteArtwork(item.id); await loadDashboard(); notify('শিল্পকর্মটি মুছে ফেলা হয়েছে।'); }
      catch (error) { notify(error.message); }
    }
  });
  document.querySelector('#profile-form').addEventListener('submit', async (event) => {
    event.preventDefault(); const form = event.currentTarget; const errorEl = document.querySelector('#profile-error'); errorEl.textContent = '';
    try {
      await TashfiAPI.saveProfile({ name: form.elements.name.value, bio: form.elements.bio.value, location: form.elements.location.value });
      notify('পরিচিতি সংরক্ষণ হয়েছে।');
    } catch (error) { errorEl.textContent = error.message; }
  });
  TashfiAPI.session().then(showDashboard).catch(() => { TashfiAPI.clearToken(); });
})();
