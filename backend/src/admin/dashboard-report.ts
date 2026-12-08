import { ForbiddenException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

export async function dashboardReport(manager: EntityManager, user: Usuario) {
  if (!user.usuarioRoles?.some(r => r.rol?.nombre === RoleName.ADMINISTRADOR)) {
    throw new ForbiddenException('Acceso exclusivo de administración');
  }
  // Solo agregados, sin datos personales, tokens ni evidencia de identidad.
  const [row] = await manager.query(`
    SELECT NOW() AS consultado_en,
      (SELECT COUNT(*)::int FROM usuarios) AS usuarios,
      (SELECT COUNT(DISTINCT u.id_usuario)::int FROM usuarios u
       JOIN usuarios_roles ur ON ur.usuario_id=u.id_usuario
       JOIN roles r ON r.id_rol=ur.rol_id
       WHERE r.nombre='propietario' AND u.estado_cuenta='ACTIVA') AS propietarios_activos,
      (SELECT COUNT(*)::int FROM publicaciones) AS publicaciones,
      (SELECT COUNT(*)::int FROM publicaciones WHERE estado='PENDIENTE_REVISION') AS publicaciones_pendientes,
      (SELECT COUNT(*)::int FROM publicaciones WHERE estado='APROBADA') AS publicaciones_aprobadas,
      (SELECT COUNT(*)::int FROM verificaciones_identidad WHERE estado='EN_VERIFICACION') AS kyc_pendientes,
      (SELECT COUNT(*)::int FROM usuarios WHERE estado_verificacion='VERIFICADO') AS usuarios_verificados,
      (SELECT COUNT(*)::int FROM solicitudes_arriendo) AS solicitudes,
      (SELECT COUNT(*)::int FROM solicitudes_arriendo WHERE estado IN ('PENDIENTE_APROBACION','EN_VERIFICACION_KYC')) AS solicitudes_pendientes,
      (SELECT COUNT(*)::int FROM reservas) AS reservas,
      (SELECT COUNT(*)::int FROM reservas WHERE estado='CONFIRMADA') AS reservas_confirmadas,
      (SELECT COUNT(*)::int FROM pagos) AS transacciones,
      (SELECT COUNT(*)::int FROM pagos WHERE estado='APROBADO') AS pagos_aprobados,
      (SELECT COUNT(*)::int FROM pagos WHERE estado='REVISION_ADMIN') AS pagos_revision,
      (SELECT COALESCE(SUM(r.importe_bruto),0) FROM reservas r JOIN pagos p ON p.id_pago=r.pago_id
       WHERE r.estado IN ('CONFIRMADA','FINALIZADA') AND p.estado='APROBADO') AS bruto_simulado,
      (SELECT COALESCE(SUM(r.comision),0) FROM reservas r JOIN pagos p ON p.id_pago=r.pago_id
       WHERE r.estado IN ('CONFIRMADA','FINALIZADA') AND p.estado='APROBADO') AS comision_simulada,
      (SELECT COUNT(*)::int FROM incidencias_soporte WHERE estado IN ('ABIERTA','EN_REVISION')) AS incidencias_abiertas,
      (SELECT COUNT(*)::int FROM incidencias_soporte WHERE estado='RESUELTA') AS incidencias_resueltas,
      (SELECT COUNT(*)::int FROM auditoria_acciones) AS eventos_auditoria,
      (SELECT MAX(fecha) FROM auditoria_acciones) AS ultimo_evento
  `);
  return row;
}
