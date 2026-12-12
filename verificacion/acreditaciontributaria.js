(() => {
  const $=id=>document.getElementById(id);
  const session=EspaciosAPI.getSession();
  if(!session){location.replace('../auth/login.html');return;}
  if(session.roles?.includes('administrador')){location.replace('../admin/acreditacionestributarias.html');return;}
  let busy=false;
  async function load(){
    try{
      const r=await EspaciosAPI.request('/tributary/me',{authenticated:true});
      const s=EspaciosAPI.getSession(), owner=r.roles.includes('propietario'), verified=r.kycStatus==='VERIFICADO';
      Object.assign(s,{roles:r.roles,rol:owner?'PROPIETARIO':'CLIENTE',propietarioHabilitado:owner,kycStatus:r.kycStatus});
      localStorage.setItem('espacioschile_user',JSON.stringify(s));window.OwnerPanel?.refresh();
      const a=r.solicitud;
      $('status').textContent=a ? ({PENDIENTE_REVISION:'Pendiente de revisión administrativa',APROBADA:'Aprobada (académica)',RECHAZADA:'Rechazada'}[a.estado] + (a.motivo?' · Motivo: '+a.motivo:'')) : owner?'Propietario habilitado previamente':'Sin solicitud';
      $('request').hidden=owner||!!a&&a.estado!=='RECHAZADA';
      $('next').textContent=owner?(verified?'Puedes publicar espacios.':'Para publicar, completa la verificación de identidad.'):'Conservas todas tus funciones de cliente.';
      $('kyc').hidden=!owner||verified;$('publish').hidden=!owner||!verified;
    }catch(e){$('message').textContent=e.message;$('request').hidden=true;}
  }
  $('refresh').onclick=load;
  $('form').onsubmit=async e=>{
    e.preventDefault();if(busy)return;
    const file=$('document').files[0];
    if(!file||file.size>5242880){$('message').textContent='Adjunta un PDF de hasta 5 MB.';return;}
    busy=true;$('send').disabled=true;
    try{
      const documento=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('No se pudo leer el archivo'));reader.readAsDataURL(new Blob([file],{type:'application/pdf'}));});
      await EspaciosAPI.request('/tributary/request',{authenticated:true,method:'POST',body:{documento,soloPrueba:$('consent').checked}});
      $('form').reset();$('message').textContent='Solicitud enviada a revisión.';await load();
    }catch(e){$('message').textContent=e.message;}finally{busy=false;$('send').disabled=false;}
  };
  load();
})();
