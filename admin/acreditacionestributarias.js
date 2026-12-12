(() => {
  const $=id=>document.getElementById(id), s=EspaciosAPI.getSession();
  if(!s?.roles?.includes('administrador'))return;
  const el=(tag,t)=>{const n=document.createElement(tag);n.textContent=t;return n;};
  async function load(){
    try{
      const rows=await EspaciosAPI.request('/tributary/admin',{authenticated:true});
      $('requests').replaceChildren();
      if(!rows.length)$('requests').append(el('p','No hay solicitudes.'));
      for(const r of rows){
        const section=el('section','');
        section.append(el('h2',r.nombres+' '+r.apellidos),el('p',r.rut+' · '+r.email),el('p',r.estado+' · Consulta simulada: requiere revisión manual'),el('p',r.motivo||''));
        const download=el('button','Descargar PDF para revisión');download.type='button';
        download.onclick=async()=>{
          download.disabled=true;
          try{
            const data=await EspaciosAPI.request('/tributary/admin/'+r.id+'/document',{authenticated:true});
            const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(data.documento),c=>c.charCodeAt(0))],{type:'application/octet-stream'}));
            const a=document.createElement('a');a.href=url;a.download='acreditacion-'+r.id+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
          }catch(e){$('message').textContent=e.message;}finally{download.disabled=false;}
        };
        section.append(download);
        if(r.estado==='PENDIENTE_REVISION'){
          const confirm=el('input','');confirm.type='checkbox';confirm.style.width='auto';
          const label=el('label','');label.append(confirm,document.createTextNode(' Revisé el documento ficticio'));
          const reason=el('textarea','');reason.placeholder='Motivo de rechazo (8–500 caracteres)';reason.maxLength=500;
          const approve=el('button','Aprobar y habilitar propietario'), reject=el('button','Rechazar');
          approve.disabled=true;confirm.onchange=()=>approve.disabled=!confirm.checked;
          async function decide(estado){
            approve.disabled=reject.disabled=true;
            try{await EspaciosAPI.request('/tributary/admin/'+r.id+'/decision',{authenticated:true,method:'PATCH',body:{estado,motivo:reason.value}});$('message').textContent='Decisión registrada.';await load();}
            catch(e){$('message').textContent=e.message;approve.disabled=!confirm.checked;reject.disabled=false;}
          }
          approve.onclick=()=>decide('APROBADA');reject.onclick=()=>decide('RECHAZADA');
          section.append(label,reason,approve,reject);
        }
        $('requests').append(section);
      }
    }catch(e){$('message').textContent=e.message;}
  }
  $('refresh').onclick=load;load();
})();
