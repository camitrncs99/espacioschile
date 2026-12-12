// Menú unificado del backoffice; navegación sin depender de Tailwind o fuentes externas.
(() => {
  'use strict';
  const base=new URL('.',document.currentScript.src);
  const active=document.body.dataset.adminSection;
  if(!active)return;
  let session;
  try{session=JSON.parse(localStorage.getItem('espacioschile_user')||'null')}catch{session=null}
  const admin=session?.isLoggedIn&&session.accessToken&&
    (session.roles?.includes('administrador')||String(session.rol||'').toUpperCase()==='ADMIN');
  if(!admin){location.replace(new URL(session?.isLoggedIn&&session.accessToken?'../inicio.html':'../auth/login.html',base));return}
  document.body.classList.add('admin-authorized');
  const paths={
    dashboard:'<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/>',
    moderation:'<path d="M3 9l2-5h14l2 5v2a3 3 0 0 1-3 3 3 3 0 0 1-3-2 3 3 0 0 1-6 0 3 3 0 0 1-6-1V9ZM4 14v6h16v-6M9 4l-1 5m7-5 1 5"/>',
    identity:'<path d="M12 22c5-2 8-5.5 8-10V5l-8-3-8 3v7c0 4.5 3 8 8 10zM8.5 12l2.5 2.5 4.5-5"/>',
    tax:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    payments:'<rect x="5" y="3" width="16" height="14" rx="2"/><circle cx="13" cy="10" r="3"/><path d="M2 7v13h16"/>',
    users:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v3"/>',
    audit:'<path d="M10 3h4l.6 2.5 2 .9 2.3-1.2 2 3.5-1.8 1.9v2.8l1.8 1.9-2 3.5-2.3-1.2-2 .9L14 21h-4l-.6-2.5-2-.9-2.3 1.2-2-3.5L5 13.4v-2.8L3.1 8.7l2-3.5 2.3 1.2 2-.9L10 3z"/><circle cx="12" cy="12" r="3"/>',
    support:'<path d="M3 13v-2a9 9 0 0 1 18 0v2M3 13a2 2 0 0 1 2-2h2v7H5a2 2 0 0 1-2-2v-3ZM21 13a2 2 0 0 0-2-2h-2v7h2a2 2 0 0 0 2-2v-3ZM17 18c0 3-2 3-5 3"/>',
    logo:'<rect x="4" y="3" width="12" height="18" rx="2"/><path d="M16 9h4v12H4M8 7h4M8 11h4M8 15h4M10 21v-3"/>',
    logout:'<path d="M10 3H4v18h6M11 12h10m-4-4 4 4-4 4"/>',
  };
  const entries=[
    ['dashboard','Dashboard General','dashboard.html','Dashboard'],
    ['moderation','Moderación de Espacios','moderaciondeespacios.html','Moderación'],
    ['identity','Verificación de Identidad','../verificacion/verificaciondeidentidadyKYC.html','Identidad'],
    ['tax','Acreditaciones tributarias','acreditacionestributarias.html','Tributaria'],
    ['payments','Transacciones y Pagos','transaccionesypagos.html','Transacciones'],
    ['users','Usuarios y Propietarios','directoriodeusuarios.html','Usuarios'],
    ['audit','Auditoría y Configuración','auditoria.html','Auditoría'],
    ['support','Incidencias de soporte','incidencias.html','Soporte']
  ];
  const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node};
  function icon(key){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);svg.innerHTML=paths[key];return svg}
  const aside=el('aside','admin-sidebar');aside.setAttribute('aria-label','Backoffice de EspaciosChile');
  const top=el('div','admin-top'),brandWrap=el('div'),brand=el('a','admin-brand');brand.href=new URL('moderaciondeespacios.html',base);
  const logo=el('span','admin-logo');logo.append(icon('logo'));
  const brandText=el('span');brandText.append(el('strong','','EspaciosChile'),el('small','','Backoffice Pro'));brand.append(logo,brandText);
  const badge=el('div','admin-module');badge.append(el('span','admin-dot'),el('span','',entries.find(e=>e[0]===active)?.[3]||'Administración'));brandWrap.append(brand,badge);
  const toggle=el('button','admin-toggle','Menú ☰');toggle.type='button';toggle.setAttribute('aria-controls','admin-navigation');toggle.setAttribute('aria-expanded','false');toggle.onclick=()=>toggle.setAttribute('aria-expanded',String(aside.classList.toggle('admin-open')));top.append(brandWrap,toggle);
  const navWrap=el('div','admin-navigation');navWrap.id='admin-navigation';navWrap.append(el('p','admin-nav-label','Gestión inmobiliaria'));const nav=el('nav');nav.setAttribute('aria-label','Secciones administrativas');
  for(const [key,label,url] of entries){const link=el('a','admin-menu-link');link.href=new URL(url,base);link.dataset.section=key;if(key===active)link.setAttribute('aria-current','page');link.append(icon(key),el('span','',label));nav.append(link)}
  navWrap.append(nav);
  const bottom=el('div','admin-bottom'),environment=el('div','admin-environment');environment.append(el('strong','','Datos de PostgreSQL · API'),el('span','','Entorno de pruebas · America/Santiago'));
  const help=el('a','admin-help');help.href=new URL('incidencias.html',base);help.append(icon('support'),el('span','','Mesa de Ayuda TI'));
  const logout=el('button','admin-logout');logout.type='button';logout.append(icon('logout'),el('span','','Cerrar sesión'));logout.onclick=e=>{e.preventDefault();e.stopPropagation();localStorage.removeItem('espacioschile_user');location.assign(new URL('../auth/login.html',base))};
  bottom.append(environment,help,logout);aside.append(top,navWrap,bottom);document.body.prepend(aside);
})();
