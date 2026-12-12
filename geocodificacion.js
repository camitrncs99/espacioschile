(() => {
  function create({address,commune,region,button,consent,status,container,initial,onChange=()=>{}}){
    let selected=null, sequence=0, map=null, marker=null, busy=false;
    const values=()=>({addressStreet:address.value.trim(),commune:commune.value.trim(),region:region.value.trim()});
    const key=()=>JSON.stringify(values());
    function display(point){
      if(!container||!window.L)return;
      try{
        container.hidden=false;
        if(!map){
          map=L.map(container,{scrollWheelZoom:false});
          L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
        }
        map.setView([point.lat,point.lng],17);
        if(marker)marker.setLatLng([point.lat,point.lng]);else marker=L.circleMarker([point.lat,point.lng],{radius:9,color:'#006d36',fillOpacity:.7}).addTo(map);
        requestAnimationFrame(()=>map?.invalidateSize());
      }catch{container.hidden=true; if(map)map.remove();map=null;marker=null;}
    }
    function clear(){
      sequence++;selected=null;
      if(marker){marker.remove();marker=null;}
      if(container)container.hidden=true;
      status.textContent='Busca y confirma la dirección antes de continuar.';
      onChange();
    }
    for (const field of [address,commune,region,consent]) {
      field.addEventListener('input',()=>{if(selected||busy)clear();});
      field.addEventListener('change',()=>{if(selected&&selected.key!==key()||!consent.checked)clear();});
    }
    async function search(){
      if(busy)return false;
      if(!consent.checked){status.textContent='Confirma el uso de la dirección de prueba con Geoapify.';return false;}
      const v=values();
      if(!v.addressStreet||!v.commune||!v.region){status.textContent='Completa dirección, comuna y región.';return false;}
      const k=key(), ticket=++sequence;
      selected=null;onChange();busy=true;button.disabled=true;status.textContent='Buscando dirección…';
      try{
        const r=await EspaciosAPI.request('/spaces/geocode',{authenticated:true,method:'POST',body:{...v,consent:true}});
        if(ticket!==sequence||k!==key())return false;
        if(!r.locationToken||!Number.isFinite(r.lat)||!Number.isFinite(r.lng))throw new Error('Respuesta de ubicación inválida');
        selected={key:k,token:r.locationToken,lat:r.lat,lng:r.lng,label:r.label};
        status.textContent='Dirección encontrada: '+r.label+'. Confirma que corresponde al espacio.';
        display(selected);onChange();return true;
      }catch(err){if(ticket===sequence)status.textContent=err.message;return false;}
      finally{busy=false;button.disabled=false;}
    }
    button.addEventListener('click',search);
    if(initial&&initial.key===key()&&initial.token&&Number.isFinite(initial.lat)&&Number.isFinite(initial.lng)){
      consent.checked=true;selected=initial;status.textContent='Dirección encontrada: '+initial.label+'. Confirma que corresponde al espacio.';display(initial);
    }
    return {search,current:()=>selected?.key===key()&&consent.checked?selected:null,clear};
  }
  window.EspaciosGeo={create};
})();
