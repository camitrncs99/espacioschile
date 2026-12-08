import { ForbiddenException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

function requireRole(user: Usuario, role: RoleName) {
  if (!user.usuarioRoles?.some(r => r.rol?.nombre === role)) {
    throw new ForbiddenException('No tienes autorización para consultar estos movimientos');
  }
}

// El propietario se obtiene exclusivamente de la cuenta autenticada.
export async function ownerPayments(manager: EntityManager, user: Usuario) {
  requireRole(user, RoleName.PROPIETARIO);
  return manager.query(
    `SELECT r.id_reserva AS reserva_id, s.id_solicitud AS solicitud_id,
       p.id_pago AS pago_id, pub.titulo, r.inicio, r.fin,
       r.estado AS estado_reserva, p.estado AS estado_pago,
       p.orden_compra, p.fecha_resultado, r.fecha_confirmacion,
       r.importe_bruto, r.comision, r.importe_neto,
       c.folio, c.fecha_emision, c.leyenda_prueba
     FROM reservas r
     JOIN pagos p ON p.id_pago=r.pago_id AND p.solicitud_id=r.solicitud_id
     JOIN solicitudes_arriendo s ON s.id_solicitud=r.solicitud_id
     JOIN publicaciones pub ON pub.id_publicacion=s.publicacion_id
     JOIN espacios e ON e.id_espacio=r.espacio_id
     LEFT JOIN comprobantes c ON c.reserva_id=r.id_reserva AND c.pago_id=p.id_pago
     WHERE e.propietario_id=$1 AND p.estado='APROBADO'
       AND r.estado IN ('CONFIRMADA','FINALIZADA')
     ORDER BY r.fecha_confirmacion DESC,r.id_reserva`, [user.id],
  );
}

// No se incluyen tokens de Webpay, credenciales, datos de tarjetas ni imágenes KYC.
export async function adminPayments(manager: EntityManager, user: Usuario) {
  requireRole(user, RoleName.ADMINISTRADOR);
  return manager.query(
    `SELECT p.id_pago AS pago_id,p.orden_compra,p.monto,p.estado AS estado_pago,
       p.fecha_inicio,p.fecha_resultado,s.id_solicitud AS solicitud_id,
       s.estado AS estado_solicitud,s.inicio,s.fin,pub.titulo,
       cli.email AS cliente,own.email AS propietario,
       r.id_reserva AS reserva_id,r.estado AS estado_reserva,r.importe_bruto,
       r.comision,r.importe_neto,c.folio,c.fecha_emision,c.leyenda_prueba
     FROM pagos p
     JOIN solicitudes_arriendo s ON s.id_solicitud=p.solicitud_id
     JOIN publicaciones pub ON pub.id_publicacion=s.publicacion_id
     JOIN espacios e ON e.id_espacio=pub.espacio_id
     JOIN usuarios cli ON cli.id_usuario=s.cliente_id
     JOIN usuarios own ON own.id_usuario=e.propietario_id
     LEFT JOIN reservas r ON r.pago_id=p.id_pago AND r.solicitud_id=s.id_solicitud
     LEFT JOIN comprobantes c ON c.reserva_id=r.id_reserva AND c.pago_id=p.id_pago
     ORDER BY p.fecha_inicio DESC,p.id_pago`,
  );
}
