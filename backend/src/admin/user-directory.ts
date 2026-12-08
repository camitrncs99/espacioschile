import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

function requireAdmin(user: Usuario) {
  if (!user.usuarioRoles?.some(r => r.rol?.nombre === RoleName.ADMINISTRADOR))
    throw new ForbiddenException('Acceso exclusivo de administración');
}

const columns = `u.id_usuario AS id,u.nombres,u.apellidos,u.email,u.estado_cuenta,u.estado_verificacion,u.fecha_registro,
  ARRAY(SELECT r.nombre FROM usuarios_roles ur JOIN roles r ON r.id_rol=ur.rol_id WHERE ur.usuario_id=u.id_usuario ORDER BY r.nombre) AS roles`;

export async function userDirectory(manager: EntityManager, actor: Usuario) {
  requireAdmin(actor);
  return manager.query(`SELECT ${columns} FROM usuarios u ORDER BY u.fecha_registro DESC,u.id_usuario`);
}

export async function userDetail(manager: EntityManager, actor: Usuario, id: string) {
  requireAdmin(actor);
  const [row] = await manager.query(`SELECT ${columns},u.telefono,u.rut,
    (SELECT COUNT(*)::int FROM espacios e WHERE e.propietario_id=u.id_usuario) AS espacios,
    (SELECT COUNT(*)::int FROM solicitudes_arriendo s WHERE s.cliente_id=u.id_usuario) AS solicitudes,
    (SELECT COUNT(*)::int FROM reservas r JOIN solicitudes_arriendo s ON s.id_solicitud=r.solicitud_id WHERE s.cliente_id=u.id_usuario) AS reservas_cliente,
    (SELECT COUNT(*)::int FROM reservas r JOIN espacios e ON e.id_espacio=r.espacio_id WHERE e.propietario_id=u.id_usuario) AS reservas_propietario
    FROM usuarios u WHERE u.id_usuario=$1`,[id]);
  if (!row) throw new NotFoundException('Usuario no encontrado');
  const history=await manager.query(`SELECT a.accion,a.fecha,a.detalle->>'motivo' AS motivo,
    CONCAT_WS(' ',v.nombres,v.apellidos) AS administrador FROM auditoria_acciones a LEFT JOIN usuarios v ON v.id_usuario=a.actor_id
    WHERE a.entidad='usuarios' AND a.identificador_objeto=$1 AND a.accion IN ('SUSPENDER_CUENTA','REHABILITAR_CUENTA')
    ORDER BY a.fecha DESC LIMIT 20`,[id]);
  return {...row,historial_estado:history};
}

export async function changeAccountStatus(manager: EntityManager, actor: Usuario, id: string, body: {estado?:unknown;motivo?:unknown}) {
  requireAdmin(actor);
  const estado=body?.estado;
  if(estado!=='ACTIVA'&&estado!=='SUSPENDIDA')throw new BadRequestException('Estado de cuenta inválido');
  const motivo=typeof body.motivo==='string'?body.motivo.trim():'';
  if(motivo.length<8||motivo.length>1000)throw new BadRequestException('Indica un motivo de 8 a 1000 caracteres');
  if(actor.id===id)throw new ForbiddenException('No puedes cambiar el estado de tu propia cuenta');
  return manager.transaction(async tx=>{
    const [target]=await tx.query(`SELECT u.estado_cuenta,EXISTS(SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id_rol=ur.rol_id
      WHERE ur.usuario_id=u.id_usuario AND r.nombre='administrador') AS admin FROM usuarios u WHERE u.id_usuario=$1 FOR UPDATE`,[id]);
    if(!target)throw new NotFoundException('Usuario no encontrado');
    if(target.admin)throw new ForbiddenException('Las cuentas administrativas se gestionan internamente');
    if(target.estado_cuenta===estado)throw new ConflictException('La cuenta ya se encuentra en ese estado');
    await tx.query('UPDATE usuarios SET estado_cuenta=$2 WHERE id_usuario=$1',[id,estado]);
    await tx.query(`INSERT INTO auditoria_acciones(actor_id,entidad,identificador_objeto,accion,detalle)
      VALUES ($1,'usuarios',$2,$3,$4::jsonb)`,[actor.id,id,estado==='SUSPENDIDA'?'SUSPENDER_CUENTA':'REHABILITAR_CUENTA',
      JSON.stringify({anterior:target.estado_cuenta,estado,motivo})]);
    // Nunca se borran ni se cancelan reservas/pagos confirmados por esta acción.
    return {id,estado_cuenta:estado};
  });
}
