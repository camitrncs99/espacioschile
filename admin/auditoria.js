(async()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node};
  const s=EspaciosAPI.getSession();
  if(!s||(s.rol!=='ADMIN'&&!s.roles?.includes('administrador')))return;
  const fmt=v=>v?new Date(v).toLocaleString('es-CL',{timeZone:'America/Santiago'}):'—';
  const amount=v=>Number(v).toLocaleString('es-CL',{style:'currency',currency:'CLP'});
  const stateLabel=v=>String(v||'—').replace(/_/g,' ');
  const pages={audit:1,operations:1};
  const requests={audit:0,operations:0,config:0};
  const status=(id,text,error=false)=>{$(id).textContent=text;$(id).className=error?'error':'muted'};
  function opts(node,values,label){
    const old=node.value;node.replaceChildren(new Option(label,''));
    for(const v of [...new Set(values)])node.append(new Option(stateLabel(v),v));
    if(values.includes(old))node.value=old;
  }
  function details(container,heading,fields){
    container.replaceChildren();
    const close=el('button','Cerrar detalle');close.type='button';close.onclick=()=>container.hidden=true;
    const row=el('div',undefined,'row');row.append(el('h3',heading),close);container.append(row);
    const dl=el('dl');
    for(const [label,value] of fields){
      const item=el('div');item.append(el('dt',label),el('dd',String(value??'—')));dl.append(item);
    }
    container.append(dl);container.hidden=false;container.scrollIntoView({behavior:'smooth',block:'nearest'});
  }
  function empty(body,n){const tr=el('tr'),td=el('td','No hay registros que coincidan.');td.colSpan=n;tr.append(td);body.append(tr)}
  function paginate(kind,data){
    const totalPages=Math.max(1,Math.ceil(data.total/data.tamano));
    pages[kind]=data.pagina;
    $(kind+'-page').textContent='Página '+data.pagina+' de '+totalPages+' · '+data.total+' registros';
    $(kind+'-prev').disabled=data.pagina<=1;
    $(kind+'-next').disabled=data.pagina>=totalPages;
  }
  async function loadAudit(){
    const seq=++requests.audit;
    status('audit-message','Consultando bitácora…');$('audit-detail').hidden=true;
    const query=new URLSearchParams({page:pages.audit,q:$('audit-q').value.trim(),entidad:$('audit-entity').value,accion:$('audit-action').value,desde:$('audit-from').value,hasta:$('audit-to').value});
    try{
      const data=await EspaciosAPI.request('/admin/audit?'+query,{authenticated:true});if(seq!==requests.audit)return;
      opts($('audit-entity'),data.opciones.map(x=>x.entidad),'Todas');
      opts($('audit-action'),data.opciones.map(x=>x.accion),'Todas');
      const body=$('audit-rows');body.replaceChildren();
      for(const a of data.registros){
        const tr=el('tr'),actor=el('td'),entity=el('td'),actions=el('td'),button=el('button','Ver detalle');
        actor.append(el('strong',a.actor||'Sistema / no informado'),el('small',a.actor_id||'—'));
        entity.append(el('strong',a.entidad),el('small',a.identificador_objeto));
        button.type='button';button.onclick=()=>details($('audit-detail'),'Evento de auditoría',[['ID',a.id],['Fecha y hora',fmt(a.fecha)],['Responsable',a.actor||'Sistema / no informado'],['Acción',stateLabel(a.accion)],['Entidad',a.entidad],['Objeto',a.identificador_objeto],...Object.entries(a.detalle||{}).map(([k,v])=>[stateLabel(k),v])]);
        actions.append(button);tr.append(el('td',fmt(a.fecha)),actor,el('td',stateLabel(a.accion)),entity,actions);body.append(tr);
      }
      if(!data.registros.length)empty(body,5);
      paginate('audit',data);status('audit-message','Bitácora actualizada.');
    }catch(e){if(seq===requests.audit)status('audit-message',e.message,true)}
  }
  function operationStates(){
    const r=$('operations-type').value==='reservas';
    opts($('operations-state'),r?['CONFIRMADA','FINALIZADA','CANCELADA']:['PENDIENTE_APROBACION','EN_VERIFICACION_KYC','APROBADA','RECHAZADA','CANCELADA','EXPIRADA'],'Todos');
  }
  async function loadOperations(){
    const seq=++requests.operations;
    status('operations-message','Consultando operaciones…');$('operations-detail').hidden=true;
    const type=$('operations-type').value,query=new URLSearchParams({page:pages.operations,tipo:type,q:$('operations-q').value.trim(),estado:$('operations-state').value});
    try{
      const data=await EspaciosAPI.request('/admin/operations?'+query,{authenticated:true});if(seq!==requests.operations)return;
      const body=$('operations-rows');body.replaceChildren();
      for(const o of data.registros){
        const tr=el('tr'),name=el('td'),period=el('td'),actions=el('td'),button=el('button','Ver detalle');
        name.append(el('strong',o.titulo),el('small',o.id));period.append(el('small',fmt(o.inicio)),el('small',fmt(o.fin)));
        button.type='button';button.onclick=()=>details($('operations-detail'),type==='reservas'?'Detalle de reserva':'Detalle de solicitud',[
          ['ID',o.id],['Solicitud',o.id_solicitud],['Publicación',o.id_publicacion],['Espacio',o.titulo],['Cliente',o.cliente],['Propietario',o.propietario],
          ['Estado',stateLabel(o.estado)],['Inicio',fmt(o.inicio)],['Término',fmt(o.fin)],['Modalidad',o.modalidad],['Total',amount(o.total)],['Fecha de registro',fmt(o.fecha)],
          ...(type==='reservas'?[['Pago',o.pago_id],['Comisión',amount(o.comision)],['Neto',amount(o.importe_neto)]]:[['Unidades',o.cantidad_unidades],['Verificación requerida',o.requiere_verificacion?'Sí':'No'],['Etapa KYC',stateLabel(o.kyc_etapa)],['Decisión',fmt(o.fecha_decision)]])
        ]);
        actions.append(button);tr.append(name,el('td',o.cliente),el('td',o.propietario),period,el('td',amount(o.total)),el('td',stateLabel(o.estado)),actions);body.append(tr);
      }
      if(!data.registros.length)empty(body,7);
      paginate('operations',data);status('operations-message','Operaciones actualizadas.');
    }catch(e){if(seq===requests.operations)status('operations-message',e.message,true)}
  }
  async function loadConfig(){
    const seq=++requests.config;status('config-message','Consultando configuración…');
    try{
      const c=await EspaciosAPI.request('/admin/configuration',{authenticated:true});if(seq!==requests.config)return;
      const data=$('config-data');data.replaceChildren();
      for(const [k,v] of [['Base de datos',c.base_datos],['Conexión',c.conexion],['Zona horaria',c.zona_horaria],['Webpay integración',c.webpay?'Habilitado (sin cobro real)':'Deshabilitado'],['KYC ficticio',c.kyc_demo?'Habilitado':'Deshabilitado'],['Comisión',c.comision_porcentaje+'%'],['Retención máxima',c.retencion_horas+' horas'],['Envío KYC',c.kyc_envio_horas+' horas'],['Corrección KYC',c.kyc_correccion_horas+' horas']]){const item=el('div');item.append(el('dt',k),el('dd',v));data.append(item)}
      status('config-message','Consultado: '+fmt(c.consultado_en));
    }catch(e){if(seq===requests.config)status('config-message',e.message,true)}
  }
  $('audit-form').onsubmit=e=>{e.preventDefault();pages.audit=1;loadAudit()};
  $('operations-form').onsubmit=e=>{e.preventDefault();pages.operations=1;loadOperations()};
  $('operations-type').onchange=()=>{operationStates();pages.operations=1;loadOperations()};
  $('audit-prev').onclick=()=>{if(pages.audit>1){pages.audit--;loadAudit()}};
  $('audit-next').onclick=()=>{pages.audit++;loadAudit()};
  $('operations-prev').onclick=()=>{if(pages.operations>1){pages.operations--;loadOperations()}};
  $('operations-next').onclick=()=>{pages.operations++;loadOperations()};
  async function all(){pages.audit=pages.operations=1;await Promise.all([loadAudit(),loadOperations(),loadConfig()])}
  $('refresh-all').onclick=all;
  operationStates();await all();
})();
