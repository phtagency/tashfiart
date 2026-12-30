(() => {
  const apiBaseUrl = String(window.TASHFI_API_BASE_URL || '').replace(/\/+$/, '');
  const apiUrl = (path) => `${apiBaseUrl}${path}`;
  const storedId = localStorage.getItem('tashfiart-visitor');
  const visitorId = storedId || (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  localStorage.setItem('tashfiart-visitor', visitorId);
  const tokenKey = 'tashfiart-admin-token';
  async function request(url, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const token = localStorage.getItem(tokenKey);
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
      headers.set('X-Access-Token', token);
    }
    const response = await fetch(url, { ...options, headers, credentials: 'include' });
    if (response.status === 401 && url.includes('/api/admin/')) localStorage.removeItem(tokenKey);
    if (response.status === 204) return null;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'অনুরোধটি সম্পন্ন করা যায়নি।');
    return data;
  }
  async function uploadImage(file) {
    const config = await request(apiUrl('/api/admin/cloudinary-signature'), { method: 'POST' });
    const body = new FormData();
    body.append('file', file);
    body.append('api_key', config.api_key);
    body.append('timestamp', config.timestamp);
    body.append('folder', config.folder);
    body.append('public_id_prefix', config.public_id_prefix);
    body.append('upload_preset', config.upload_preset);
    body.append('signature', config.signature);
    const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloud_name)}/image/upload`, {
      method: 'POST',
      body
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error?.message || 'ছবি আপলোড করা যায়নি।');
    return { image_url: result.secure_url, image_public_id: result.public_id };
  }
  window.TashfiAPI = {
    visitorId,
    get artworks() { return request(apiUrl(`/api/artworks?visitorId=${encodeURIComponent(visitorId)}`)); },
    get profile() { return request(apiUrl('/api/profile')); },
    login: (credentials) => request(apiUrl('/api/admin/login'), { method: 'POST', body: JSON.stringify(credentials) }),
    session: () => request(apiUrl('/api/admin/session')),
    logout: async () => {
      try { await request(apiUrl('/api/admin/logout'), { method: 'POST' }); }
      finally { localStorage.removeItem(tokenKey); }
    },
    uploadImage,
    adminArtworks: () => request(apiUrl('/api/admin/artworks')),
    saveArtwork: (id, body) => request(apiUrl(id ? `/api/admin/artworks/${id}` : '/api/admin/artworks'), { method: id ? 'PUT' : 'POST', body }),
    deleteArtwork: (id) => request(apiUrl(`/api/admin/artworks/${id}`), { method: 'DELETE' }),
    saveProfile: (profile) => request(apiUrl('/api/admin/profile'), { method: 'PUT', body: JSON.stringify(profile) }),
    react: (id) => request(apiUrl(`/api/artworks/${id}/reactions`), { method: 'POST', body: JSON.stringify({ visitorId }) }),
    setToken: (token) => localStorage.setItem(tokenKey, token),
    clearToken: () => localStorage.removeItem(tokenKey),
    hasToken: () => Boolean(localStorage.getItem(tokenKey))
  };
})();
