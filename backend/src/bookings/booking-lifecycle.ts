import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

// Llamar bajo el bloqueo de la fila espacios, compartido con aprobaciones y Webpay.
export async function refreshSpaceLifecycle(manager: EntityManager, spaceId: string) {
  await manager.query(`UPDATE reservas SET estado='FINALIZADA'
    WHERE espacio_id=$1 AND estado='CONFIRMADA' AND fin<=clock_timestamp()`,[spaceId]);
  await manager.query(`UPDATE retenciones SET estado='EXPIRADA'
    WHERE espacio_id=$1 AND estado='VIGENTE' AND (vence_en<=clock_timestamp() OR inicio<=clock_timestamp())`,[spaceId]);
  await manager.query(`UPDATE solicitudes_arriendo s SET estado='EXPIRADA',fecha_decision=clock_timestamp(),kyc_vence_en=NULL
    FROM publicaciones p WHERE p.id_publicacion=s.publicacion_id AND p.espacio_id=$1
    AND s.estado IN ('PENDIENTE_APROBACION','EN_VERIFICACION_KYC','APROBADA')
    AND NOT EXISTS (SELECT 1 FROM reservas r WHERE r.solicitud_id=s.id_solicitud)
    AND (s.inicio<=clock_timestamp() OR (s.estado='APROBADA' AND NOT EXISTS
      (SELECT 1 FROM retenciones h WHERE h.solicitud_id=s.id_solicitud AND h.estado='VIGENTE'
        AND h.vence_en>clock_timestamp() AND h.inicio>clock_timestamp())))`,[spaceId]);
  await rejectConflictingPending(manager,spaceId);
  // Nunca modifica una retención aprobada ni una reserva confirmada.
  await manager.query(`UPDATE solicitudes_arriendo s
    SET estado='RECHAZADA',motivo_rechazo='La publicación ya no está habilitada para recibir arriendos.',fecha_decision=clock_timestamp(),kyc_vence_en=NULL
    FROM publicaciones p JOIN espacios e ON e.id_espacio=p.espacio_id JOIN usuarios u ON u.id_usuario=e.propietario_id
    WHERE s.publicacion_id=p.id_publicacion AND p.espacio_id=$1
      AND s.estado IN ('PENDIENTE_APROBACION','EN_VERIFICACION_KYC')
      AND (p.estado<>'APROBADA' OR u.estado_verificacion<>'VERIFICADO' OR u.estado_cuenta<>'ACTIVA')`,[spaceId]);
}

export async function rejectConflictingPending(manager: EntityManager, spaceId: string) {
  await manager.query(`UPDATE solicitudes_arriendo s SET estado='RECHAZADA',
    motivo_rechazo='El período solicitado ya no está disponible porque existe una reserva confirmada.',
    fecha_decision=clock_timestamp(),kyc_vence_en=NULL
    FROM publicaciones p WHERE p.id_publicacion=s.publicacion_id AND p.espacio_id=$1
      AND s.estado IN ('PENDIENTE_APROBACION','EN_VERIFICACION_KYC')
      AND EXISTS (SELECT 1 FROM reservas r WHERE r.espacio_id=$1 AND r.estado IN ('CONFIRMADA','FINALIZADA')
        AND r.solicitud_id<>s.id_solicitud AND r.inicio<s.fin AND r.fin>s.inicio)`,[spaceId]);
}

// Un espacio por transacción: no retiene bloqueos en otros espacios mientras espera.
export async function refreshBookingLifecycle(manager: EntityManager, scope?: {clientId:string}|{ownerId:string}) {
  const where=scope?('clientId' in scope?'AND s.cliente_id=$1':'AND e.propietario_id=$1'):'';
  const args=scope?['clientId' in scope?scope.clientId:scope.ownerId]:[];
  const rows=await manager.query(`SELECT DISTINCT p.espacio_id FROM solicitudes_arriendo s
    JOIN publicaciones p ON p.id_publicacion=s.publicacion_id JOIN espacios e ON e.id_espacio=p.espacio_id
    WHERE (s.estado IN ('PENDIENTE_APROBACION','EN_VERIFICACION_KYC') OR
       (s.estado='APROBADA' AND NOT EXISTS(SELECT 1 FROM reservas r WHERE r.solicitud_id=s.id_solicitud)) OR
       EXISTS(SELECT 1 FROM reservas r WHERE r.solicitud_id=s.id_solicitud AND r.estado='CONFIRMADA' AND r.fin<=clock_timestamp()))
       ${where} ORDER BY p.espacio_id`,args);
  for(const {espacio_id} of rows) {
    await manager.transaction(async tx=>{
      const locked=await tx.query('SELECT id_espacio FROM espacios WHERE id_espacio=$1 FOR UPDATE',[espacio_id]);
      if(locked.length)await refreshSpaceLifecycle(tx,espacio_id);
    });
  }
}

export async function cancelUnpaidBooking(manager: EntityManager, id: string, clientId: string) {
  return manager.transaction(async tx=>{
    const [first]=await tx.query(`SELECT p.espacio_id FROM solicitudes_arriendo s JOIN publicaciones p ON p.id_publicacion=s.publicacion_id
      WHERE s.id_solicitud=$1 AND s.cliente_id=$2`,[id,clientId]);
    if(!first)throw new NotFoundException('Solicitud no encontrada');
    await tx.query('SELECT id_espacio FROM espacios WHERE id_espacio=$1 FOR UPDATE',[first.espacio_id]);
    const [request]=await tx.query(`SELECT estado,inicio FROM solicitudes_arriendo WHERE id_solicitud=$1 AND cliente_id=$2 FOR UPDATE`,[id,clientId]);
    if(!request)throw new NotFoundException('Solicitud no encontrada');
    if(!['PENDIENTE_APROBACION','EN_VERIFICACION_KYC','APROBADA'].includes(request.estado)||new Date(request.inicio)<=new Date()){
      throw new BadRequestException('La solicitud ya no admite cancelación');
    }
    const [protectedPayment]=await tx.query(`SELECT 1 FROM reservas WHERE solicitud_id=$1
      UNION ALL SELECT 1 FROM pagos WHERE solicitud_id=$1 AND estado IN ('APROBADO','REVISION_ADMIN') LIMIT 1`,[id]);
    if(protectedPayment)throw new BadRequestException('La solicitud tiene un pago confirmado o en revisión. Contacta a soporte.');
    if(request.estado==='APROBADA'){
      const holds=await tx.query(`SELECT 1 FROM retenciones WHERE solicitud_id=$1 AND estado='VIGENTE'
        AND vence_en>clock_timestamp() AND inicio>clock_timestamp()`,[id]);
      if(!holds.length)throw new BadRequestException('La retención ya no está vigente; actualiza Mi Actividad.');
    }
    await tx.query("UPDATE solicitudes_arriendo SET estado='CANCELADA',fecha_decision=clock_timestamp(),kyc_vence_en=NULL WHERE id_solicitud=$1",[id]);
    await tx.query("UPDATE retenciones SET estado='LIBERADA' WHERE solicitud_id=$1 AND estado='VIGENTE'",[id]);
    await tx.query("INSERT INTO auditoria_acciones (actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'solicitudes_arriendo',$2,'CANCELAR_SOLICITUD_CLIENTE','{}'::jsonb)",[clientId,id]);
    // Un resultado autorizado tardío de Webpay continúa entrando a REVISION_ADMIN.
    return {id,estado:'CANCELADA'};
  });
}
