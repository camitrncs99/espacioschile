(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const session = EspaciosAPI.getSession();
  const id = new URLSearchParams(location.search).get('id');
  if (!session || session.rol !== 'PROPIETARIO') {
    location.replace(session ? '../inicio.html' : '../auth/login.html');
    return;
  }
  let original, images = [], busy = false, saved = false, rules = null, picker = null;
  const labels = {modificacionesEstructurales:'Modificaciones estructurales',accesoNocturno:'Acceso nocturno',cargaPesada:'Carga pesada',eventosPublico:'Eventos y atención de público'};
  const fields = {title:'title',description:'description',type:'tipoId',surface:'surfaceM2',capacity:'capacityPeople',mode:'pricingMode',price:'unitPrice',region:'region',commune:'commune',address:'addressStreet'};
  function message(text, error=false) {
    $('edit-message').textContent = text;
    $('edit-message').className = error ? 'error' : 'success';
  }
  function button(text, handler, disabled=false) {
    const b = document.createElement('button'); b.type='button'; b.textContent=text;
    b.disabled=disabled || busy || saved; b.addEventListener('click',handler);return b;
  }
  function swap(i,j) {
    if (busy || saved) return;
    [images[i],images[j]]=[images[j],images[i]];renderPhotos();
  }
  function renderPhotos() {
    const list=$('photo-list');list.replaceChildren();
    $('photo-count').textContent=images.length+' de 5 fotografías';
    images.forEach((url,i)=>{
      const card=document.createElement('div');card.className='photo-card';
      const placeholder=()=>{const p=document.createElement('div');p.className='photo-placeholder';p.textContent='Imagen no disponible';return p;};
      if (/^(https?:\/\/|data:image\/(?:jpeg|png|webp);base64,)/i.test(url)) {
        const img=document.createElement('img');img.alt='Fotografía '+(i+1);img.referrerPolicy='no-referrer';
        img.addEventListener('error',()=>img.replaceWith(placeholder()),{once:true});img.src=url;card.append(img);
      } else card.append(placeholder());
      const label=document.createElement('p');label.textContent=i===0?'Portada':'Fotografía '+(i+1);card.append(label);
      card.append(button('← Mover',()=>swap(i,i-1),i===0),button('Mover →',()=>swap(i,i+1),i===images.length-1),
        button('Quitar',()=>{if(!busy&&!saved){images.splice(i,1);renderPhotos();}}));
      if(i>0)card.append(button('Usar como portada',()=>{if(!busy&&!saved){images.unshift(images.splice(i,1)[0]);renderPhotos();}}));
      list.append(card);
    });
    $('photo-input').disabled=busy||saved||images.length>=5;
    $('save').disabled=busy||saved||images.length===0;
  }
  function initRules(value) {
    try {
      const obj=JSON.parse(value);
      if(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(labels).some(k=>Object.hasOwn(obj,k))) rules=obj;
    } catch {}
    if(!rules) {$('conditions').value=value;return;}
    $('text-conditions').hidden=true;$('rules').hidden=false;
    for(const [key,label] of Object.entries(labels)){
      const wrap=document.createElement('label');wrap.textContent=label;
      const sel=document.createElement('select');sel.dataset.rule=key;
      sel.add(new Option('No declarado',''));sel.add(new Option('Sí','si'));sel.add(new Option('No','no'));
      sel.value=['si','no'].includes(rules[key])?rules[key]:'';wrap.append(sel);$('rules').append(wrap);
    }
  }
  function conditions() {
    if(!rules)return $('conditions').value;
    const next={...rules};let changed=false;
    for(const sel of $('rules').querySelectorAll('select')){
      const key=sel.dataset.rule,prev=['si','no'].includes(rules[key])?rules[key]:'';
      if(sel.value!==prev){changed=true;if(sel.value)next[key]=sel.value;else delete next[key];}
    }
    return changed?JSON.stringify(next):original.condiciones;
  }
  async function encode(file) {
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)throw new Error(file.name+': usa JPG, PNG o WebP de hasta 5 MB.');
    const bitmap=await createImageBitmap(file);
    try {
      const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const result=canvas.toDataURL('image/jpeg',0.75);
      if(!result.startsWith('data:image/jpeg;base64,')||result.length>2000000)throw new Error('No fue posible comprimir '+file.name);
      return result;
    }finally{bitmap.close();}
  }
  $('photo-input').addEventListener('change',async()=>{
    const files=[...$('photo-input').files];$('photo-input').value='';
    if(busy||saved||!files.length)return;
    if(images.length+files.length>5){message('Solo puedes conservar hasta 5 fotografías. Quita alguna antes de agregar más.',true);return;}
    busy=true;renderPhotos();
    try {
      const added=[];for(const file of files)added.push(await encode(file));
      images.push(...added);message('Fotografías agregadas. Guarda para aplicar los cambios.');
    }catch(error){message(error.message||'No fue posible leer las fotografías.',true);}
    finally{busy=false;renderPhotos();}
  });
  function numberOrNull(elem){return elem.value===''?null:Number(elem.value);}
  $('edit-form').addEventListener('submit',async event=>{
    event.preventDefault();if(busy||saved||!original||!images.length)return;
    const draft={...original,title:$('title').value,description:$('description').value,images:[...images]};
    delete draft.id;delete draft.estado;delete draft.locked;
    if(!original.locked){
      for(const [field,key] of Object.entries(fields)){
        if(['title','description'].includes(field))continue;
        draft[key]=['surface','capacity','price'].includes(field)?numberOrNull($(field)):$(field).value;
      }
      const changed=['addressStreet','commune','region'].some(key=>String(draft[key]).trim()!==String(original[key]).trim());
      if(changed){
        const point=picker?.current();
        if(!point){message('Busca y confirma la nueva dirección antes de guardar.',true);return;}
        draft.locationToken=point.token;
      }
      draft.condiciones=conditions();
      draft.amenityIds=[...$('amenities').querySelectorAll('input:checked')].map(el=>el.value);
    }
    busy=true;renderPhotos();message('Guardando cambios…');
    try{
      const result=await EspaciosAPI.request('/spaces/'+encodeURIComponent(id)+'/edit',{method:'PUT',authenticated:true,body:draft});
      saved=true;
      message(result.changed?'Cambios guardados y enviados a revisión.':'No se detectaron cambios.');
      $('edit-form').hidden=true;
    }catch(error){message(error.message,true);}
    finally{busy=false;renderPhotos();}
  });
  async function load(){
    if(!id){message('No se indicó la publicación.',true);return;}
    try{
      const [data,catalog]=await Promise.all([EspaciosAPI.request('/spaces/'+encodeURIComponent(id)+'/edit',{authenticated:true}),EspaciosAPI.request('/spaces/catalog')]);
      original=data;images=[...data.images];
      for(const t of catalog.types)$('type').add(new Option(t.nombre,t.id));
      for(const [field,key] of Object.entries(fields))$(field).value=data[key]??'';
      for(const a of catalog.amenities){
        const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.value=a.id;check.checked=data.amenityIds.includes(a.id);
        label.append(check,document.createTextNode(a.nombre));$('amenities').append(label);
      }
      picker=EspaciosGeo.create({address:$('address'),commune:$('commune'),region:$('region'),
        button:$('geo-search'),consent:$('geo-consent'),status:$('geo-status'),container:$('geo-map')});
      initRules(data.condiciones);
      $('contract-fields').disabled=data.locked;$('locked-info').hidden=!data.locked;
      $('edit-form').hidden=false;renderPhotos();message('Publicación cargada.');
    }catch(error){message(error.message,true);}
  }
  load();
})();
