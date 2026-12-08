import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

function admin(user:Usuario) {
  if(!user.usuarioRoles?.some(r=>r.rol?.nombre===RoleName.ADMINISTRADOR))
    throw new ForbiddenException('Acceso exclusivo de administración');
}
function text(value:unknown,max=150) {
  if(value===undefined||value==='')return '';
  if(typeof value!=='string'||value.length>max)throw new BadRequestException('Filtro inválido');
  return value.trim();
}
function page(value:unknown) {
  if(value===undefined||value==='')return 1;
  if(typeof value!=='string'||!/^\d{1,6}$/.test(value)||Number(value)<1)throw new BadRequestException('Página inválida');
  return Number(value);
}
const size=50;
const allowedDetail = ['estado','anterior','estado_nuevo','motivo','rol','ambiente','origen','pagoId','reservaId','autorId','publicacionId','solicitudId','razon'];
// Solo campos escalares conocidos; no retornar payloads, tokens ni documentos.
export function auditDetail(value:unknown) {
  const result:Record<string,string|number|boolean>={};
  if(value&&typeof value==='object'&&!Array.isArray(value))for(const key of allowedDetail){
    const v=(value as Record<string,unknown>)[key];
    if(typeof v==='string')result[key]=v.slice(0,1000);
    else if(typeof v==='number'||typeof v==='boolean')result[key]=v;
  }
  return result;
}
export async function auditReport(manager:EntityManager,user:Usuario,filters:Record<string,unknown>) {
  admin(user);
  const p=page(filters.page),q=text(filters.q),entidad=text(filters.entidad,60),accion=text(filters.accion,80);
  const from=text(filters.desde,10),to=text(filters.hasta,10);
  for(const d of [from,to])if(d&&(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d))throw new BadRequestException('Fecha inválida');
  if(from&&to&&from>to)throw new BadRequestException('El rango de fechas es inválido');
  const args=[q,entidad,accion,from,to];
  const where=`WHERE ($1='' OR strpos(lower(concat_ws(' ',a.id_evento::text,a.actor_id::text,a.identificador_objeto::text,a.accion,a.entidad,u.nombres,u.apellidos)),lower($1))>0)
    AND ($2='' OR a.entidad=$2) AND ($3='' OR a.accion=$3)
    AND (NULLIF($4,'')::date IS NULL OR a.fecha>=(NULLIF($4,'')::date::timestamp AT TIME ZONE 'America/Santiago'))
    AND (NULLIF($5,'')::date IS NULL OR a.fecha<((NULLIF($5,'')::date+1)::timestamp AT TIME ZONE 'America/Santiago'))`;
  const base='FROM auditoria_acciones a LEFT JOIN usuarios u ON u.id_usuario=a.actor_id ';
  const [count]=await manager.query('SELECT COUNT(*)::int AS total '+base+where,args);
  const rows=await manager.query(`SELECT a.id_evento AS id,a.actor_id,a.entidad,a.identificador_objeto,a.accion,a.detalle,a.fecha,
    NULLIF(concat_ws(' ',u.nombres,u.apellidos),'') AS actor ${base}${where}
    ORDER BY a.fecha DESC,a.id_evento DESC LIMIT $6 OFFSET $7`,[...args,size,(p-1)*size]);
  const options=await manager.query('SELECT DISTINCT entidad,accion FROM auditoria_acciones ORDER BY entidad,accion');
  return {total:count.total,pagina:p,tamano:size,registros:rows.map((r:any)=>({...r,detalle:auditDetail(r.detalle)})),opciones:options};
}

export async function configuration(manager:EntityManager,user:Usuario) {
  admin(user);
  const [row]=await manager.query('SELECT NOW() AS consultado_en');
  const demo=process.env.NODE_ENV!=='production';
  return {consultado_en:row.consultado_en,base_datos:'PostgreSQL',conexion:'Disponible',zona_horaria:'America/Santiago',
    webpay:demo&&process.env.WEBPAY_INTEGRATION==='true',kyc_demo:demo&&process.env.KYC_DEMO==='true',
    comision_porcentaje:10,retencion_horas:24,kyc_envio_horas:48,kyc_correccion_horas:24};
}

export async function bookingOverview(manager:EntityManager,user:Usuario,filters:Record<string,unknown>) {
  admin(user);
  const kind=text(filters.tipo,20)||'solicitudes',p=page(filters.page),q=text(filters.q),state=text(filters.estado,30);
  if(!['solicitudes','reservas'].includes(kind))throw new BadRequestException('Tipo de consulta inválido');
  const reservation=kind==='reservas';
  // Consulta explícita: sin dirección privada, tokens, autorización bancaria ni documentación KYC.
  const common=`FROM solicitudes_arriendo s JOIN publicaciones p ON p.id_publicacion=s.publicacion_id
    JOIN espacios e ON e.id_espacio=p.espacio_id JOIN usuarios c ON c.id_usuario=s.cliente_id JOIN usuarios o ON o.id_usuario=e.propietario_id`;
  const join=reservation?' JOIN reservas r ON r.solicitud_id=s.id_solicitud':'';
  const id=reservation?'r.id_reserva':'s.id_solicitud',status=reservation?'r.estado':'s.estado';
  const where=`WHERE ($1='' OR strpos(lower(concat_ws(' ',${id}::text,s.id_solicitud::text,p.titulo,c.nombres,c.apellidos,o.nombres,o.apellidos)),lower($1))>0) AND ($2='' OR ${status}=$2)`;
  const [count]=await manager.query('SELECT COUNT(*)::int AS total '+common+join+' '+where,[q,state]);
  const select=reservation?`r.id_reserva AS id,r.estado,r.inicio,r.fin,r.importe_bruto AS total,r.comision,r.importe_neto,r.fecha_confirmacion AS fecha,r.pago_id`:
    `s.id_solicitud AS id,s.estado,s.inicio,s.fin,s.importe_total AS total,s.fecha_solicitud AS fecha,s.cantidad_unidades,s.requiere_verificacion,s.kyc_etapa,s.fecha_decision`;
  const rows=await manager.query(`SELECT ${select},s.id_solicitud,p.id_publicacion,p.titulo,p.modalidad,
    concat_ws(' ',c.nombres,c.apellidos) AS cliente,concat_ws(' ',o.nombres,o.apellidos) AS propietario
    ${common}${join} ${where} ORDER BY fecha DESC,id DESC LIMIT $3 OFFSET $4`,[q,state,size,(p-1)*size]);
  return {total:count.total,pagina:p,tamano:size,registros:rows};
}
