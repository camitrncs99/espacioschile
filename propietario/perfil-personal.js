(async () => {
  'use strict';
  const $ = id => document.getElementById(id);
  let session;
  try { session = JSON.parse(localStorage.getItem('espacioschile_user')); } catch {}
  if (!session?.isLoggedIn || !session.accessToken) { location.replace('../auth/login.html'); return; }
  if (String(session.rol).toUpperCase() === 'ADMIN' || session.roles?.includes('administrador')) {
    location.replace('../admin/moderaciondeespacios.html'); return;
  }
  let photoChange, reading = false, loaded = false;
  const msg = (text, success = false) => { $('message').textContent = text; $('message').className = success ? 'success' : 'error'; };
  const showPhoto = photo => {
    const img = $('profile-photo');
    const safe = typeof photo === 'string' && /^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/i.test(photo);
    img.hidden = !safe;
    if (safe) img.src = photo; else img.removeAttribute('src');
    $('photo-status').textContent = safe ? 'Fotografía de perfil' : 'Sin fotografía.';
  };
  function render(p) {
    $('personal-data').replaceChildren();
    for (const [name, value] of [
      ['Nombre', p.nombres + ' ' + p.apellidos], ['Correo electrónico', p.email], ['RUT', p.rut],
      ['Fecha de nacimiento', String(p.fecha_nacimiento || '').slice(0,10)], ['Nacionalidad', p.nacionalidad], ['Género', p.genero]
    ]) {
      const div=document.createElement('div'), dt=document.createElement('dt'), dd=document.createElement('dd');
      dt.textContent=name; dd.textContent=value||'No informado'; div.append(dt,dd); $('personal-data').append(div);
    }
    $('phone').value=p.telefono||''; $('description').value=p.descripcion||'';
    $('photo').value=''; photoChange=undefined; showPhoto(p.foto);
    $('public-profile').href='../explorer/perfilpublico.html?id='+encodeURIComponent(p.id);
    const labels={NO_VERIFICADO:'No verificada',EN_VERIFICACION:'En revisión',VERIFICADO:'Verificada (pruebas)',RECHAZADO:'Rechazada',REVOCADA:'Revocada'};
    const owner=p.roles.includes('propietario'), verified=p.estado_verificacion==='VERIFICADO';
    $('identity-status').textContent='Identidad: '+(labels[p.estado_verificacion]||p.estado_verificacion);
    $('owner-status').textContent=owner?'Tienes habilitadas las funciones de propietario y cliente.':verified?'Puedes habilitar las funciones de propietario desde aquí.':'Para habilitar las funciones de propietario debes verificar primero tu identidad.';
    $('identity-link').textContent=owner?'Consultar verificación':verified?'Habilitar funciones de propietario':'Iniciar o consultar verificación';
    window.EspaciosAvatar?.update(p.id, p.foto, session.accessToken);
    const suspended=p.estado_cuenta==='SUSPENDIDA';
    for(const id of ['phone','description','photo','remove-photo','save'])$(id).disabled=suspended;
    $('profile-content').hidden=false; loaded=true;
  }
  $('photo').onchange = async () => {
    const file=$('photo').files[0];
    if (!file) return;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024) { msg('Selecciona una imagen JPEG, PNG o WebP de hasta 5 MB.'); return; }
    reading=true; $('save').disabled=$('remove-photo').disabled=$('photo').disabled=true;
    const url=URL.createObjectURL(file);
    try {
      const img=new Image(); img.src=url; await img.decode();
      const scale=Math.min(1,512/Math.max(img.naturalWidth,img.naturalHeight));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale)); canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      const ctx=canvas.getContext('2d'); ctx.fillStyle='#fff'; ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const data=canvas.toDataURL('image/jpeg',0.85);
      if(!data.startsWith('data:image/jpeg;base64,') || data.length>23+4*Math.ceil(512*1024/3)) throw new Error('No se pudo ajustar la fotografía');
      photoChange=data; showPhoto(data); msg('Fotografía preparada. Guarda los cambios para publicarla.',true);
    } catch(e) { msg('No se pudo leer la imagen seleccionada.'); }
    finally { URL.revokeObjectURL(url);reading=false;$('save').disabled=$('remove-photo').disabled=$('photo').disabled=false; }
  };
  $('remove-photo').onclick=()=>{photoChange=null;$('photo').value='';showPhoto(null);msg('Fotografía retirada de la vista previa. Guarda los cambios.',true)};
  $('profile-form').onsubmit=async event=>{
    event.preventDefault(); if(!loaded||reading)return;
    const body={telefono:$('phone').value,descripcion:$('description').value};
    if(photoChange!==undefined)body.foto=photoChange;
    const controls=[$('save'),$('remove-photo'),$('photo'),$('phone'),$('description')];controls.forEach(el=>el.disabled=true);
    try {
      const p=await EspaciosAPI.request('/profile/me',{method:'PATCH',authenticated:true,body});
      render(p);msg('Perfil actualizado correctamente.',true);
    } catch(e){msg(e.message);}
    finally{controls.forEach(el=>el.disabled=false);}
  };
  try{const p=await EspaciosAPI.request('/profile/me',{authenticated:true});render(p);if(p.estado_cuenta==='SUSPENDIDA')msg('Cuenta suspendida: consulta tus compromisos existentes o contacta a soporte.');else $('message').textContent='';}
  catch(e){msg(e.message);}
})();
