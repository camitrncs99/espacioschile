(() => {
  'use strict';
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
  const stars=n=>'★'.repeat(Number(n)||0)+'☆'.repeat(5-(Number(n)||0));
  function renderPublic(container,data){
    container.replaceChildren();
    container.append(el('p',data.cantidad?Number(data.promedio).toLocaleString('es-CL')+' / 5 · '+data.cantidad+' '+(data.cantidad===1?'valoración':'valoraciones'):'Todavía no hay valoraciones visibles.'));
    const list=el('div','','review-list');
    for(const r of data.valoraciones||[]){
      const article=el('article');
      article.append(el('strong',r.autor||'Usuario'),el('p',stars(r.puntuacion),'review-stars'),el('p',r.comentario||'Sin comentario'));
      list.append(article);
    }
    container.append(list);
  }
  async function open(reservationId){
    const previous=document.querySelector('.review-dialog');if(previous)return;
    const dialog=el('dialog','','review-dialog'),title=el('h2','Valoración del arriendo');
    const status=el('p','Consultando valoración…','review-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const close=el('button','Cerrar');close.type='button';close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.append(title,status,close);document.body.append(dialog);dialog.showModal();
    const path='/reviews/reservation/'+encodeURIComponent(reservationId);
    try{
      const data=await EspaciosAPI.request(path,{authenticated:true});
      if(!dialog.open)return;
      const old=data.valoracion;
      title.textContent=data.tipo==='ESPACIO'?'Valorar espacio y propietario':'Valorar al cliente';
      status.textContent='';
      if(old&&!old.visible)dialog.insertBefore(el('p','Esta valoración fue ocultada por administración. Editarla o volver a crearla no restablecerá su visibilidad. Motivo: '+(old.motivo_ocultacion||'No informado'),'review-warning'),status);
      const form=el('form'),ratingLabel=el('label','Puntuación (obligatoria)'),rating=el('select');rating.required=true;
      rating.append(new Option('Selecciona las estrellas',''));
      for(let i=1;i<=5;i++)rating.append(new Option(stars(i)+' · '+i+' / 5',String(i)));
      rating.value=old?String(old.puntuacion):'';ratingLabel.append(rating);
      const commentLabel=el('label','Comentario (opcional)'),comment=el('textarea');comment.maxLength=1000;comment.value=old?.comentario||'';comment.placeholder='Describe tu experiencia sin publicar datos personales.';commentLabel.append(comment);
      const actions=el('div','','review-actions'),save=el('button',old?'Guardar cambios':'Publicar valoración','review-primary');save.type='submit';actions.append(save);
      const remove=el('button','Eliminar valoración','review-danger');remove.type='button';
      function busy(value){save.disabled=remove.disabled=close.disabled=value}
      form.onsubmit=async e=>{
        e.preventDefault();busy(true);status.textContent='Guardando…';
        try{const result=await EspaciosAPI.request(path,{method:old?'PATCH':'POST',authenticated:true,body:{puntuacion:Number(rating.value),comentario:comment.value}});dialog.close();alert(result.visible?'Valoración guardada.':'Valoración guardada; continúa oculta por decisión administrativa.')}
        catch(err){status.textContent=err.message;busy(false)}
      };
      if(old){remove.onclick=async()=>{if(!confirm('¿Eliminar tu valoración?'))return;busy(true);try{await EspaciosAPI.request(path,{method:'DELETE',authenticated:true});dialog.close();alert('Valoración eliminada.')}catch(err){status.textContent=err.message;busy(false)}};actions.append(remove)}
      form.append(ratingLabel,commentLabel,actions);dialog.insertBefore(form,status);
    }catch(e){status.textContent=e.message}
  }
  window.EspaciosReviews={open,renderPublic,stars};
})();
