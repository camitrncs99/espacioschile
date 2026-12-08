// Componente compartido: menú lateral, rutas, sección activa y cierre de sesión.
(() => {
  'use strict';
  const base = new URL('.', document.currentScript.src);
  const home = new URL('../inicio.html', base);
  const login = new URL('../auth/login.html', base);
  const session = () => {
    try { return JSON.parse(localStorage.getItem('espacioschile_user') || 'null'); }
    catch { return null; }
  };
  const isOwner = s => !!(s?.isLoggedIn && s.accessToken &&
    String(s.rol || '').toUpperCase() !== 'ADMIN' && !s.roles?.includes('administrador') &&
    (String(s.rol || '').toUpperCase() === 'PROPIETARIO' || s.roles?.includes('propietario')));
  const paths = {
    spaces: '<path d="M3 21V7l9-4 9 4v14H3zM8 21v-8h8v8M11 16h2m-2 3h2"/>',
    bookings: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h2m4 0h2m-8 4h2m4 0h2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    messages: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',
    payments: '<rect x="5" y="3" width="16" height="14" rx="2"/><circle cx="13" cy="10" r="3"/><path d="M2 7v13h16"/>',
    identity: '<path d="M12 22c5-2 8-5.5 8-10V5l-8-3-8 3v7c0 4.5 3 8 8 10z" fill="currentColor" stroke="none"/><path d="m8.5 12 2.5 2.5 4.5-5" stroke="white"/>',
    settings: '<path d="M10 3h4l.6 2.5 2 .9 2.3-1.2 2 3.5-1.8 1.9v2.8l1.8 1.9-2 3.5-2.3-1.2-2 .9L14 21h-4l-.6-2.5-2-.9-2.3 1.2-2-3.5L5 13.4v-2.8L3.1 8.7l2-3.5 2.3 1.2 2-.9L10 3z"/><circle cx="12" cy="12" r="3"/>',
    logout: '<path d="M10 3H4v18h6M11 12h10m-4-4 4 4-4 4"/>',
  };
  const entries = [
    ['spaces', 'Mis Espacios', 'dashboardpropietario.html'],
    ['bookings', 'Mis Reservas', 'gestionreservas.html'],
    ['calendar', 'Calendario', 'gestioncalendario.html'],
    ['messages', 'Mensajes', 'mensajes.html'],
    ['payments', 'Pagos', 'pagos.html'],
    ['identity', 'Verificación de Identidad', '../verificacion/verificacionidentidad.html'],
    ['settings', 'Configuración', 'configuracion.html'],
    ['logout', 'Cerrar Sesión', '../auth/login.html'],
  ];
  function icon(key) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','1.8');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML = paths[key]; // Únicamente iconos estáticos definidos arriba.
    return svg;
  }
  function refresh() {
    const active = document.body.dataset.ownerSection;
    const main = document.querySelector('main');
    if (!active || !main) return;
    const s = session();
    const shared = document.body.hasAttribute('data-owner-shared');
    let sidebar = document.querySelector('.owner-sidebar');
    if (!isOwner(s)) {
      sidebar?.remove();
      if (shared) { main.parentElement.classList.remove('owner-layout'); return; }
      if (document.body.hasAttribute('data-owner-placeholder')) {
        location.replace(s?.isLoggedIn && s.accessToken ? home.href : login.href);
      }
      return;
    }
    if (sidebar) return;
    let layout = main.parentElement;
    if (layout === document.body) {
      layout = document.createElement('div');
      main.before(layout);
      layout.append(main);
    }
    layout.classList.add('owner-layout');
    sidebar = document.createElement('aside');
    sidebar.className = 'owner-sidebar';
    sidebar.setAttribute('aria-label', 'Panel del propietario');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'owner-menu-toggle';
    toggle.textContent = 'Menú del propietario ☰';
    toggle.setAttribute('aria-expanded','false');
    toggle.setAttribute('aria-controls','owner-menu');
    toggle.onclick = () => toggle.setAttribute('aria-expanded', String(sidebar.classList.toggle('owner-menu-open')));
    const nav = document.createElement('nav');
    nav.id = 'owner-menu';
    nav.setAttribute('aria-label','Secciones del propietario');
    for (const [key, label, target] of entries) {
      const a = document.createElement('a');
      a.className = 'owner-menu-item';
      a.dataset.section = key;
      a.href = new URL(target, base).href;
      if (key === active) a.setAttribute('aria-current','page');
      const text = document.createElement('span');
      text.className = 'owner-menu-label';
      text.textContent = label;
      a.append(icon(key),text);
      if (key === 'identity') {
        const badge = document.createElement('span');
        badge.className = 'owner-menu-badge';
        badge.textContent = 'Consultar estado';
        a.append(badge);
      }
      if (key === 'logout') a.addEventListener('click', e => {
        e.preventDefault();
        // Evita una segunda redirección del gestor heredado de sesión.
        e.stopPropagation();
        localStorage.removeItem('espacioschile_user');
        location.assign(login.href);
      });
      nav.append(a);
    }
    sidebar.append(toggle,nav);
    main.before(sidebar);
  }
  window.OwnerPanel = { refresh };
  refresh();
})();
