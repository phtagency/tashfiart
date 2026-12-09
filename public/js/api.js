(() => {
  const storedId = localStorage.getItem('tashfiart-visitor');
  const visitorId = storedId || (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  localStorage.setItem('tashfiart-visitor', visitorId);
  const tokenKey = 'tashfiart-admin-token';
  async function request(url, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const token = localStorage.getItem(tokenKey);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(url, { ...options, headers });
    if (response.status === 401 && url.includes('/api/admin/')) localStorage.removeItem(tokenKey);
    if (response.status === 204) return null;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'অনুরোধটি সম্পন্ন করা যায়নি।');
    return data;
  }
  window.TashfiAPI = {
    visitorId,
    get artworks() { return request(`/api/artworks?visitorId=${encodeURIComponent(visitorId)}`); },
    get profile() { return request('/api/profile'); },
    login: (credentials) => request('/api/admin/login', { method: 'POST', body: JSON.stringify(credentials) }),
    adminArtworks: () => request('/api/admin/artworks'),
    saveArtwork: (id, body) => request(id ? `/api/admin/artworks/${id}` : '/api/admin/artworks', { method: id ? 'PUT' : 'POST', body }),
    deleteArtwork: (id) => request(`/api/admin/artworks/${id}`, { method: 'DELETE' }),
    saveProfile: (profile) => request('/api/admin/profile', { method: 'PUT', body: JSON.stringify(profile) }),
    react: (id) => request(`/api/artworks/${id}/reactions`, { method: 'POST', body: JSON.stringify({ visitorId }) }),
    setToken: (token) => localStorage.setItem(tokenKey, token),
    clearToken: () => localStorage.removeItem(tokenKey),
    hasToken: () => Boolean(localStorage.getItem(tokenKey))
  };
})();
