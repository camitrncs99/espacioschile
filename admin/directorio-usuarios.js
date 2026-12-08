(async () => {
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node};
  const session=EspaciosAPI.getSession();
  if(!session||(session.rol!=='ADMIN'&&!session.roles?.includes('administrador')))return;
  let records=[], detail=null, sequence=0, saving=false;
  const status=(id,text,ok=false)=>{$(id).textContent=text;$(id).className=ok?'success':'error'};
  const labels={cliente:'Cliente',propietario:'Propietario',administrador:'Administrador',NO_VERIFICADO:'No verificada',EN_VERIFICACION:'En revisión',VERIFICADO:'Verificada',RECHAZADO:'Rechazada',REVOCADA:'Revocada',ACTIVA:'Activa',SUSPENDIDA:'Suspendida'};
  const fmt=value=>value?new Date(value).toLocaleString('es-CL',{timeZone:'America/Santiago'}):'—';
  function render(){
    $('total').textContent=records.length;
    $('owners').textContent=records.filter(u=>u.estado_cuenta==='ACTIVA'&&u.roles.includes('propietario')).length;
    $('verified').textContent=records.filter(u=>u.estado_verificacion==='VERIFICADO').length;
    $('suspended').textContent=records.filter(u=>u.estado_cuenta==='SUSPENDIDA').length;
    const q=$('search').value.trim().toLowerCase();
    const filtered=records.filter(u=>
      (!q||[u.nombres,u.apellidos,u.email,u.id,u.nombres+' '+u.apellidos].join(' ').toLowerCase().includes(q))&&
      (!$('role').value||u.roles.includes($('role').value))&&(!$('account').value||u.estado_cuenta===$('account').value)&&(!$('identity').value||u.estado_verificacion===$('identity').value));
    $('count').textContent=filtered.length+' de '+records.length+' cuentas';$('rows').replaceChildren();
    for(const u of filtered){
      const tr=el('tr'),name=el('td');name.append(el('strong',u.nombres+' '+u.apellidos),el('small',u.email),el('small',u.id));
      const roles=el('td',u.roles.map(r=>labels[r]||r).join(' · ')),account=el('td'),identity=el('td'),actions=el('td'),button=el('button','Ver detalle');
      account.append(el('span',labels[u.estado_cuenta]||u.estado_cuenta,'badge '+u.estado_cuenta));
      identity.append(el('span',labels[u.estado_verificacion]||u.estado_verificacion,'badge '+u.estado_verificacion));
      button.type='button';button.onclick=()=>open(u.id);actions.append(button);
      tr.append(name,roles,account,identity,el('td',fmt(u.fecha_registro)),actions);$('rows').append(tr);
    }
    if(!filtered.length){const row=el('tr'),cell=el('td','No hay cuentas que coincidan.');cell.colSpan=6;row.append(cell);$('rows').append(row)}
  }
  async function load(){
    $('refresh').disabled=true;
    try{records=await EspaciosAPI.request('/admin/users',{authenticated:true});render();status('message','Directorio actualizado.',true)}
    catch(e){status('message',e.message)}
    finally{$('refresh').disabled=false}
  }
  function renderDetail(u){
    detail=u;$('detail-name').textContent=u.nombres+' '+u.apellidos;$('detail-data').replaceChildren();
    for(const [title,value] of [['ID',u.id],['Correo',u.email],['RUT',u.rut],['Teléfono',u.telefono],['Roles',u.roles.map(r=>labels[r]||r).join(' · ')],['Cuenta',labels[u.estado_cuenta]],['Identidad',labels[u.estado_verificacion]],['Registro',fmt(u.fecha_registro)],['Espacios',u.espacios],['Solicitudes',u.solicitudes],['Reservas como cliente',u.reservas_cliente],['Reservas como propietario',u.reservas_propietario]]){
      const node=el('div');node.append(el('dt',title),el('dd',String(value??'No informado')));$('detail-data').append(node);
    }
    const protectedAccount=u.roles.includes('administrador'),suspended=u.estado_cuenta==='SUSPENDIDA';
    $('status-form').hidden=protectedAccount;$('protected').hidden=!protectedAccount;
    $('action-title').textContent=suspended?'Rehabilitar cuenta':'Suspender cuenta';$('change-status').textContent=$('action-title').textContent;
    $('reason').value='';$('history').replaceChildren();
    for(const h of u.historial_estado||[]){const row=el('article');row.append(el('strong',h.accion==='SUSPENDER_CUENTA'?'Suspensión':'Rehabilitación'),el('p',fmt(h.fecha)+' · '+(h.administrador||'Administración')),el('p',h.motivo||'Sin motivo informado'));$('history').append(row)}
    if(!$('history').children.length)$('history').append(el('p','Sin intervenciones registradas.'));
    $('user-detail').hidden=false;
  }
  async function open(id){
    if(saving)return;
    const seq=++sequence;
    try {const u=await EspaciosAPI.request('/admin/users/'+encodeURIComponent(id),{authenticated:true});if(seq!==sequence)return;renderDetail(u);$('detail-message').textContent='';$('user-detail').scrollIntoView({behavior:'smooth',block:'start'})}
    catch(e){if(seq===sequence)status('message',e.message)}
  }
  $('close').onclick=()=>{if(saving)return;++sequence;detail=null;$('user-detail').hidden=true};
  $('status-form').onsubmit=async e=>{
    e.preventDefault();if(saving||!detail)return;
    const id=detail.id,estado=detail.estado_cuenta==='SUSPENDIDA'?'ACTIVA':'SUSPENDIDA',motivo=$('reason').value.trim();
    if(motivo.length<8){status('detail-message','Indica un motivo de al menos 8 caracteres.');return}
    if(!confirm(estado==='SUSPENDIDA'?'¿Suspender la cuenta? Se conservarán sus reservas confirmadas.':'¿Rehabilitar esta cuenta?'))return;
    saving=true;$('change-status').disabled=$('reason').disabled=$('close').disabled=true;
    try{
      await EspaciosAPI.request('/admin/users/'+encodeURIComponent(id)+'/status',{method:'PATCH',authenticated:true,body:{estado,motivo}});
      const updated=await EspaciosAPI.request('/admin/users/'+encodeURIComponent(id),{authenticated:true});renderDetail(updated);
      await load();status('detail-message',estado==='SUSPENDIDA'?'Cuenta suspendida correctamente.':'Cuenta rehabilitada correctamente.',true);
    }catch(err){status('detail-message',err.message)}
    finally{saving=false;$('change-status').disabled=$('reason').disabled=$('close').disabled=false}
  };
  for(const id of ['search','role','account','identity'])$(id).addEventListener(id==='search'?'input':'change',render);
  $('refresh').onclick=load;
  await load();
})();
