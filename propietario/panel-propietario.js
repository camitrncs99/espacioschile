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
  const isClient = s => !!(s?.isLoggedIn && s.accessToken &&
    String(s.rol || '').toUpperCase() !== 'ADMIN' && !s.roles?.includes('administrador') &&
    (['CLIENTE','PROPIETARIO'].includes(String(s.rol || '').toUpperCase()) || s.roles?.includes('cliente')));
  const views = ['pendientes','por-pagar','confirmadas','historial'];
  const paths = {
    pendientes: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    'por-pagar': '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
    confirmadas: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 5 3 3 5-5"/>',
    historial: '<path d="M3 12a9 9 0 1 1 3 6.7M3 5v7h7m2-5v5l3 2"/>',
    profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    publish: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M12 7v10M7 12h10"/>',
    support: '<path d="M3 12a9 9 0 0 1 18 0v4a3 3 0 0 1-3 3h-3M3 12v3a2 2 0 0 0 2 2h2v-5H3zm18 0h-4v5h2a2 2 0 0 0 2-2"/>',
    owner: '<path d="M3 21V7l9-4 9 4v14H3zM8 21v-8h8v8"/>',
    spaces: '<path d="M3 21V7l9-4 9 4v14H3zM8 21v-8h8v8M11 16h2m-2 3h2"/>',
    bookings: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h2m4 0h2m-8 4h2m4 0h2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    messages: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',
    payments: '<rect x="5" y="3" width="16" height="14" rx="2"/><circle cx="13" cy="10" r="3"/><path d="M2 7v13h16"/>',
    identity: '<path d="M12 22c5-2 8-5.5 8-10V5l-8-3-8 3v7c0 4.5 3 8 8 10z" fill="currentColor" stroke="none"/><path d="m8.5 12 2.5 2.5 4.5-5" stroke="white"/>',
    tax: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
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
    ['tax','Acreditación tributaria','../verificacion/acreditaciontributaria.html'],
    ['settings', 'Configuración', 'configuracion.html'],
    ['logout', 'Cerrar Sesión', '../auth/login.html'],
  ];
  const clientEntries = [
    ['pendientes','Pendientes','../cliente/mi-actividad.html?vista=pendientes'],
    ['por-pagar','Por pagar','../cliente/mi-actividad.html?vista=por-pagar'],
    ['confirmadas','Confirmadas','../cliente/mi-actividad.html?vista=confirmadas'],
    ['historial','Historial','../cliente/mi-actividad.html?vista=historial'],
    ['profile','Mi perfil personal','configuracion.html?panel=cliente'],
    ['identity','Verificación de identidad','../verificacion/verificacionidentidad.html?panel=cliente'],
    ['tax','Acreditación tributaria','../verificacion/acreditaciontributaria.html'],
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
    const ownerSection = document.body.dataset.ownerSection;
    const activity = document.body.dataset.clientSection === 'activity';
    const main = document.querySelector('main');
    if ((!ownerSection && !activity) || !main) return;
    const s = session();
    const shared = document.body.hasAttribute('data-owner-shared');
    const params = new URLSearchParams(location.search);
    const clientMode = activity || (shared && (params.get('panel') === 'cliente' || !isOwner(s)));
    const mode = clientMode ? 'client' : 'owner';
    const view = params.get('vista');
    const active = activity ? (views.includes(view) ? view : 'pendientes') :
      clientMode && ownerSection === 'settings' ? 'profile' : ownerSection;
    let sidebar = document.querySelector('.owner-sidebar');
    const allowed = clientMode ? isClient(s) : isOwner(s);
    document.body.classList.toggle('client-panel', clientMode && allowed);
    if (!allowed) {
      sidebar?.remove();
      if (shared || activity) { main.parentElement.classList.remove('owner-layout'); return; }
      if (document.body.hasAttribute('data-owner-placeholder')) {
        location.replace(s?.isLoggedIn && s.accessToken ? home.href : login.href);
      }
      return;
    }
    const identityLink = document.getElementById('identity-link');
    if (clientMode && identityLink) {
      const url = new URL(identityLink.href);
      url.searchParams.set('panel','cliente'); identityLink.href = url.href;
    }
    const signature = mode + ':' + isOwner(s);
    if (sidebar?.dataset.menuSignature === signature) {
      for (const a of sidebar.querySelectorAll('[data-section]')) {
        if (a.dataset.section === active) a.setAttribute('aria-current','page');
        else a.removeAttribute('aria-current');
      }
      return;
    }
    sidebar?.remove();
    let layout = main.parentElement;
    if (layout === document.body) {
      layout = document.createElement('div');
      main.before(layout);
      layout.append(main);
    }
    layout.classList.add('owner-layout');
    sidebar = document.createElement('aside');
    sidebar.className = 'owner-sidebar';
    sidebar.dataset.menuSignature = signature;
    sidebar.setAttribute('aria-label', clientMode ? 'Panel del cliente' : 'Panel del propietario');
    if (clientMode) {
      const brand = document.createElement('a');
      brand.className = 'client-panel-brand';
      brand.href = home.href;
      brand.textContent = 'EspaciosChile';
      const account = document.createElement('a');
      account.className = 'client-panel-account';
      account.href = new URL('configuracion.html?panel=cliente', base).href;
      account.setAttribute('aria-label','Mi perfil personal');
      const avatar = document.createElement('img');
      avatar.dataset.sessionAvatar = 'true';
      avatar.alt = '';
      avatar.src = new URL('../avatar-default.svg',base).href;
      const name = document.createElement('span');
      name.textContent = s.nombre || 'Mi cuenta';
      account.append(avatar,name);
      sidebar.append(brand,account);
    }
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'owner-menu-toggle';
    toggle.textContent = clientMode ? 'Menú del cliente ☰' : 'Menú del propietario ☰';
    toggle.setAttribute('aria-expanded','false');
    toggle.setAttribute('aria-controls',clientMode ? 'client-menu' : 'owner-menu');
    toggle.onclick = () => toggle.setAttribute('aria-expanded', String(sidebar.classList.toggle('owner-menu-open')));
    const nav = document.createElement('nav');
    nav.id = clientMode ? 'client-menu' : 'owner-menu';
    nav.setAttribute('aria-label',clientMode ? 'Secciones del cliente' : 'Secciones del propietario');
    const menu = clientMode ? [
      ...clientEntries,
      ['search','Buscar espacios','../explorer/buscadorespacios.html'],
      ['publish','Publicar espacio','../publicar/publicarespacio.html'],
      ['support','Contacto Local','../contacto.html'],
      ...(isOwner(s) ? [['owner','Panel de propietario','dashboardpropietario.html']] : []),
      ['logout','Cerrar Sesión','../auth/login.html']
    ] : entries;
    for (const [key, label, target] of menu) {
      const a = document.createElement('a');
      a.className = 'owner-menu-item';
      a.dataset.section = key;
      a.href = new URL(target, base).href;
      if (key === active) a.setAttribute('aria-current','page');
      const text = document.createElement('span');
      text.className = 'owner-menu-label';
      text.textContent = label;
      a.append(icon(key),text);
      if (key === 'identity' && !clientMode) {
        const badge = document.createElement('span');
        badge.className = 'owner-menu-badge';
        badge.textContent = 'Consultar estado';
        a.append(badge);
      }
      if (activity && views.includes(key)) a.addEventListener('click', e => {
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || typeof window.switchTab !== 'function') return;
        e.preventDefault();
        window.switchTab(key);
        sidebar.classList.remove('owner-menu-open');
        toggle.setAttribute('aria-expanded','false');
      });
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
    if (clientMode) window.EspaciosAvatar?.refresh();
  }
  window.OwnerPanel = { refresh };
  refresh();
})();
