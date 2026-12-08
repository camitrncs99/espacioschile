// Una sola fotografía de cuenta para todas las cabeceras.
(() => {
  'use strict';
  const key = 'espacioschile_user';
  const fallback = new URL('avatar-default.svg', document.currentScript.src).href;
  const hasPhoto = s => Object.prototype.hasOwnProperty.call(s, 'fotoPerfil');
  let pendingToken = null;
  function session() {
    try {
      const s = JSON.parse(localStorage.getItem(key) || 'null');
      return s?.isLoggedIn && s.accessToken ? s : null;
    } catch (_) { return null; }
  }
  function safePhoto(photo) {
    return typeof photo === 'string' && /^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/i.test(photo) ? photo : null;
  }
  function paint(s) {
    const src = safePhoto(s?.fotoPerfil) || fallback;
    for (const image of document.querySelectorAll('img[data-session-avatar]')) {
      image.referrerPolicy = 'no-referrer';
      image.onerror = () => {
        if (image.src !== fallback) image.src = fallback;
      };
      if (image.getAttribute('src') !== src) image.src = src;
    }
  }
  function update(id, photo, accessToken) {
    const s = session();
    if (!s || s.id !== id || (accessToken && s.accessToken !== accessToken)) return;
    s.fotoPerfil = safePhoto(photo);
    try { localStorage.setItem(key, JSON.stringify(s)); }
    catch (_) { /* La foto sigue disponible en el servidor. */ }
    paint(s);
  }
  async function refresh() {
    const s = session();
    paint(s);
    // Sesiones abiertas antes de este cambio: recuperar una vez la foto real.
    if (!s || hasPhoto(s) || pendingToken === s.accessToken ||
        !document.querySelector('img[data-session-avatar]')) return;
    const token = s.accessToken;
    pendingToken = token;
    try {
      let user;
      if (window.EspaciosAPI) {
        user = await EspaciosAPI.request('/auth/me', { authenticated: true });
      } else {
        const response = await fetch('http://localhost:3000/auth/me', {
          headers: { Authorization: 'Bearer ' + token }
        });
        if (!response.ok) return;
        user = await response.json();
      }
      const current = session();
      // No restaurar datos de una cuenta anterior ni sobreescribir una foto recién guardada.
      if (current?.accessToken === token && !hasPhoto(current) && user.id === current.id &&
          Object.prototype.hasOwnProperty.call(user, 'fotoPerfil')) update(user.id, user.fotoPerfil, token);
    } catch (_) { /* Avatar neutro si el servidor no está disponible. */ }
    finally { if (pendingToken === token) pendingToken = null; }
  }
  window.EspaciosAvatar = { refresh, update };
  window.addEventListener('storage', e => { if (e.key === key || e.key === null) refresh(); });
  window.addEventListener('pageshow', refresh);
  refresh();
})();
