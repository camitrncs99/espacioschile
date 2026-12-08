(() => {
  'use strict';
  if(!document.body.classList.contains('admin-authorized'))return;
  const $=id=>document.getElementById(id);
  const integer=new Intl.NumberFormat('es-CL');
  const money=new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',minimumFractionDigits:0,maximumFractionDigits:2});
  const fmtDate=v=>v?new Date(v).toLocaleString('es-CL',{timeZone:'America/Santiago',dateStyle:'short',timeStyle:'short'}):'Sin eventos';
  const stats=document.querySelectorAll('[data-stat]'),amounts=document.querySelectorAll('[data-money]');
  async function load(){
    $('dashboard-refresh').disabled=true;$('dashboard-error').textContent='';$('dashboard-updated').textContent='Consultando indicadores…';
    try{
      const data=await EspaciosAPI.request('/admin/dashboard',{authenticated:true});
      for(const node of stats){const n=data[node.dataset.stat];node.textContent=n==null?'—':integer.format(Number(n))}
      for(const node of amounts){const n=data[node.dataset.money];node.textContent=n==null?'—':money.format(Number(n))}
      $('last-audit').textContent=fmtDate(data.ultimo_evento);
      $('dashboard-updated').textContent='Última consulta: '+fmtDate(data.consultado_en)+' · Hora de Chile continental';
    }catch(e){
      for(const node of [...stats,...amounts])node.textContent='—';
      $('last-audit').textContent='—';$('dashboard-updated').textContent='No se pudieron cargar los indicadores.';$('dashboard-error').textContent=e.message;
    }finally{$('dashboard-refresh').disabled=false}
  }
  $('dashboard-refresh').onclick=load;load();
})();
