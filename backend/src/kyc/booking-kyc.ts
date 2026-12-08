import { EntityManager } from 'typeorm';

// Expiration is evaluated on access and at every evidence submission. Only
// submission windows expire; an administrative review never consumes them.
export async function expireBookingKyc(manager: EntityManager, scope: { clientId: string } | { ownerId: string }) {
  const isClient = 'clientId' in scope;
  const condition = isClient
    ? 's.cliente_id=$1'
    : 'EXISTS (SELECT 1 FROM publicaciones p JOIN espacios e ON e.id_espacio=p.espacio_id WHERE p.id_publicacion=s.publicacion_id AND e.propietario_id=$1)';
  await manager.query(
    `UPDATE solicitudes_arriendo s SET estado='EXPIRADA',kyc_etapa='PLAZO_VENCIDO',kyc_vence_en=NULL,fecha_decision=clock_timestamp()
     WHERE estado='EN_VERIFICACION_KYC' AND kyc_etapa IN ('ESPERANDO_ENVIO_1','ESPERANDO_REENVIO_2')
       AND kyc_vence_en<=clock_timestamp() AND ${condition}`,
    [isClient ? scope.clientId : scope.ownerId],
  );
}

export async function attachBookingEvidence(manager: EntityManager, clientId: string, verificationId: string) {
  await expireBookingKyc(manager, { clientId });
  await manager.query(
    `UPDATE solicitudes_arriendo SET verificacion_id=$2,kyc_vence_en=NULL,
       kyc_etapa=CASE WHEN kyc_etapa='ESPERANDO_ENVIO_1' THEN 'EN_REVISION_1' ELSE 'EN_REVISION_2' END
     WHERE cliente_id=$1 AND estado='EN_VERIFICACION_KYC'
       AND kyc_etapa IN ('ESPERANDO_ENVIO_1','ESPERANDO_REENVIO_2') AND kyc_vence_en>clock_timestamp()`,
    [clientId, verificationId],
  );
}

export async function resolveBookingEvidence(manager: EntityManager, clientId: string, verificationId: string, approved: boolean) {
  if (approved) {
    await manager.query(
      `UPDATE solicitudes_arriendo SET estado='PENDIENTE_APROBACION',kyc_etapa='APROBADA',kyc_vence_en=NULL
       WHERE cliente_id=$1 AND verificacion_id=$2 AND estado='EN_VERIFICACION_KYC' AND kyc_etapa IN ('EN_REVISION_1','EN_REVISION_2')`,
      [clientId, verificationId],
    );
  } else {
    await manager.query(
      `UPDATE solicitudes_arriendo SET kyc_etapa='ESPERANDO_REENVIO_2',kyc_vence_en=clock_timestamp()+INTERVAL '24 hours'
       WHERE cliente_id=$1 AND verificacion_id=$2 AND estado='EN_VERIFICACION_KYC' AND kyc_etapa='EN_REVISION_1'`,
      [clientId, verificationId],
    );
    await manager.query(
      `UPDATE solicitudes_arriendo SET estado='RECHAZADA',kyc_etapa='RECHAZADA_DEFINITIVA',kyc_vence_en=NULL,
         fecha_decision=clock_timestamp(),motivo_rechazo='La segunda revisión de identidad fue rechazada.'
       WHERE cliente_id=$1 AND verificacion_id=$2 AND estado='EN_VERIFICACION_KYC' AND kyc_etapa='EN_REVISION_2'`,
      [clientId, verificationId],
    );
  }
}
