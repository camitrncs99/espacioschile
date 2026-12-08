(() => {
  'use strict';
  const root=document.querySelector('[data-payment-panel]'), admin=root?.dataset.paymentPanel==='admin';
  if(!root)return;
  const $=id=>document.getElementById(id);
  const session=EspaciosAPI.getSession();
  const hasRole=role=>session?.roles?.includes(role);
  const logout=$('payment-logout');
  if(logout)logout.onclick=()=>{localStorage.removeItem('espacioschile_user');location.href='../auth/login.html'};
  if(!hasRole(admin?'administrador':'propietario')){
    $('payment-message').textContent='Acceso exclusivo de una cuenta autorizada. Inicia sesión con el rol correspondiente.';
    return;
  }
  const money=new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',minimumFractionDigits:0,maximumFractionDigits:2});
  const fmt=v=>v==null?'—':money.format(Number(v));
  const date=v=>v?new Date(v).toLocaleString('es-CL',{timeZone:'America/Santiago',dateStyle:'short',timeStyle:'short'}):'—';
  const states={PENDIENTE:'Pendiente',APROBADO:'Aprobado',RECHAZADO:'Rechazado',REVISION_ADMIN:'Revisión administrativa',CONFIRMADA:'Confirmada',FINALIZADA:'Finalizada',CANCELADA:'Cancelada'};
  const el=(tag,value,cls)=>{const node=document.createElement(tag);node.textContent=value??'—';if(cls)node.className=cls;return node};
  const state=value=>el('span',states[value]||value||'Sin reserva','payment-state '+(states[value]?value:''));
  let rows=[];
  function details(r){
    const list=[
      ['Espacio',r.titulo],['Orden de compra',r.orden_compra],['ID de pago',r.pago_id],['Estado de pago',states[r.estado_pago]||r.estado_pago],
      ['Solicitud',r.solicitud_id],['Reserva',r.reserva_id],['Estado de reserva',states[r.estado_reserva]||r.estado_reserva],
      ['Inicio',date(r.inicio)],['Término',date(r.fin)],['Resultado del pago',date(r.fecha_resultado)],
      ['Importe bruto',fmt(r.importe_bruto)],['Comisión (10 %)',fmt(r.comision)],['Importe neto',fmt(r.importe_neto)],
      ['Folio del comprobante',r.folio],['Emisión',date(r.fecha_emision)],['Leyenda',r.leyenda_prueba],
    ];
    if(admin)list.splice(4,0,['Cliente',r.cliente],['Propietario',r.propietario],['Monto del intento',fmt(r.monto)],['Fecha de inicio del intento',date(r.fecha_inicio)],['Estado de solicitud',r.estado_solicitud]);
    const fields=$('payment-fields');fields.replaceChildren();
    for(const [name,value] of list){
      const p=el('p','');p.append(el('strong',name+': '),document.createTextNode(value??'—'));fields.append(p);
    }
    fields.append(el('p','Información de prueba; no acredita operaciones monetarias reales.','notice'));
    $('payment-detail').showModal();
  }
  function render(){
    const q=$('payment-search').value.trim().toLowerCase(),filter=$('payment-status')?.value||'';
    const matches=rows.filter(r=>(!filter||r.estado_pago===filter)&&[r.titulo,r.orden_compra,r.pago_id,r.reserva_id,r.solicitud_id,r.cliente,r.propietario,r.folio].filter(Boolean).join(' ').toLowerCase().includes(q));
    // Los indicadores reflejan todos los registros autorizados, no solo la búsqueda.
    const confirmed=rows.filter(r=>r.estado_pago==='APROBADO'&&['CONFIRMADA','FINALIZADA'].includes(r.estado_reserva));
    const sum=key=>confirmed.reduce((n,r)=>n+Math.round(Number(r[key]||0)*100),0)/100;
    for(const [id,key] of [['sum-gross','importe_bruto'],['sum-commission','comision'],['sum-net','importe_neto']])$(id).textContent=fmt(sum(key));
    if(admin){
      $('sum-attempts').textContent=String(rows.length);
      $('sum-approved').textContent=String(rows.filter(r=>r.estado_pago==='APROBADO').length);
      $('sum-review').textContent=String(rows.filter(r=>r.estado_pago==='REVISION_ADMIN').length);
    }
    $('payment-count').textContent=matches.length+' de '+rows.length+' movimientos';
    const tbody=$('payment-rows');tbody.replaceChildren();
    for(const r of matches){
      const tr=el('tr',''),td=(v)=>el('td',v);
      const title=td('');title.append(el('strong',admin?r.orden_compra:r.titulo),el('small',admin?r.titulo:r.reserva_id));
      const status=td('');status.append(state(admin?r.estado_pago:r.estado_reserva));
      if(admin)tr.append(title,td(r.cliente),td(date(r.fecha_inicio)),status,td(fmt(r.monto)),td(r.reserva_id?'Vinculada':'Sin reserva'));
      else tr.append(title,td(date(r.fecha_confirmacion)),status,td(fmt(r.importe_bruto)),td(fmt(r.comision)),td(fmt(r.importe_neto)));
      const action=td(''),button=el('button','Ver detalle');button.type='button';button.onclick=()=>details(r);action.append(button);tr.append(action);tbody.append(tr);
    }
    if(!matches.length){const tr=el('tr',''),cell=el('td','No hay movimientos que coincidan.');cell.colSpan=7;tr.append(cell);tbody.append(tr)}
  }
  async function load(){
    $('payment-refresh').disabled=true;$('payment-message').textContent='Consultando movimientos…';
    try{
      const data=await EspaciosAPI.request('/transactions/'+(admin?'admin':'owner'),{authenticated:true});
      if(!Array.isArray(data))throw Error('Respuesta inesperada del servidor');
      rows=data;$('payment-panel').hidden=false;render();$('payment-message').textContent='';
    }catch(e){rows=[];if(!$('payment-panel').hidden)render();$('payment-panel').hidden=true;$('payment-message').textContent=e.message}
    finally{$('payment-refresh').disabled=false}
  }
  $('payment-search').oninput=render;if($('payment-status'))$('payment-status').onchange=render;
  $('payment-refresh').onclick=load;$('payment-close').onclick=()=>$('payment-detail').close();load();
})();
