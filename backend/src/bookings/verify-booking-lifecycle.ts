// Mantiene intacta la BD de pruebas mediante tablas temporales y rollback.
import { strict as assert } from 'assert';
import { AppDataSource } from '../database/data-source';
import { cancelUnpaidBooking, refreshSpaceLifecycle } from './booking-lifecycle';

async function main(){
  await AppDataSource.initialize();
  const runner=AppDataSource.createQueryRunner();
  await runner.connect();await runner.startTransaction();
  try{
    await runner.query(`
      CREATE TEMP TABLE usuarios(id_usuario text,estado_verificacion text,estado_cuenta text) ON COMMIT DROP;
      CREATE TEMP TABLE espacios(id_espacio text,propietario_id text) ON COMMIT DROP;
      CREATE TEMP TABLE publicaciones(id_publicacion text,espacio_id text,estado text) ON COMMIT DROP;
      CREATE TEMP TABLE solicitudes_arriendo(id_solicitud text,publicacion_id text,cliente_id text,estado text,inicio timestamptz,fin timestamptz,fecha_decision timestamptz,kyc_vence_en timestamptz,motivo_rechazo text) ON COMMIT DROP;
      CREATE TEMP TABLE retenciones(solicitud_id text,espacio_id text,estado text,inicio timestamptz,vence_en timestamptz) ON COMMIT DROP;
      CREATE TEMP TABLE pagos(solicitud_id text,estado text) ON COMMIT DROP;
      CREATE TEMP TABLE reservas(solicitud_id text,espacio_id text,estado text,inicio timestamptz,fin timestamptz) ON COMMIT DROP;
      CREATE TEMP TABLE auditoria_acciones(actor_id text,entidad text,identificador_objeto text,accion text,detalle jsonb) ON COMMIT DROP;
      INSERT INTO usuarios VALUES ('owner','VERIFICADO','ACTIVA');
      INSERT INTO espacios VALUES ('e','owner');
      INSERT INTO publicaciones VALUES ('pub','e','APROBADA');
    `);
    const insert=async(id:string,state:string,from:string,to:string)=>runner.query(
      "INSERT INTO solicitudes_arriendo(id_solicitud,publicacion_id,cliente_id,estado,inicio,fin) VALUES ($1,'pub','client',$2,NOW()+$3::interval,NOW()+$4::interval)",[id,state,from,to]);
    await insert('old','PENDIENTE_APROBACION','-2 hours','-1 hour');
    await insert('held-expired','APROBADA','2 days','2 days 1 hour');
    await insert('held-started','APROBADA','-1 hour','1 hour');
    await insert('paid-past','APROBADA','-2 days','-1 day');
    await insert('paid-future','APROBADA','4 days','4 days 2 hours');
    await insert('conflict','PENDIENTE_APROBACION','4 days 1 hour','4 days 3 hours');
    await insert('adjacent','PENDIENTE_APROBACION','4 days 2 hours','4 days 3 hours');
    await insert('cancel','APROBADA','6 days','6 days 1 hour');
    await insert('pending','EN_VERIFICACION_KYC','7 days','7 days 1 hour');
    await insert('review','APROBADA','8 days','8 days 1 hour');
    await runner.query(`INSERT INTO reservas VALUES
      ('paid-past','e','CONFIRMADA',NOW()-INTERVAL '2 days',NOW()-INTERVAL '1 day'),
      ('paid-future','e','CONFIRMADA',NOW()+INTERVAL '4 days',NOW()+INTERVAL '4 days 2 hours');
      INSERT INTO retenciones VALUES
      ('held-expired','e','VIGENTE',NOW()+INTERVAL '2 days',NOW()-INTERVAL '1 hour'),
      ('held-started','e','VIGENTE',NOW()-INTERVAL '1 hour',NOW()+INTERVAL '1 hour'),
      ('cancel','e','VIGENTE',NOW()+INTERVAL '6 days',NOW()+INTERVAL '1 hour'),
      ('review','e','VIGENTE',NOW()+INTERVAL '8 days',NOW()+INTERVAL '1 hour');
      INSERT INTO pagos VALUES ('paid-past','APROBADO'),('paid-future','APROBADO'),('review','REVISION_ADMIN');`);
    const status=async(id:string)=>(await runner.query('SELECT estado FROM solicitudes_arriendo WHERE id_solicitud=$1',[id]))[0].estado;
    const hold=async(id:string)=>(await runner.query('SELECT estado FROM retenciones WHERE solicitud_id=$1',[id]))[0].estado;
    await refreshSpaceLifecycle(runner.manager,'e');
    for(const id of ['old','held-expired','held-started'])assert.equal(await status(id),'EXPIRADA');
    assert.equal(await hold('held-expired'),'EXPIRADA');assert.equal(await hold('held-started'),'EXPIRADA');
    assert.equal((await runner.query("SELECT estado FROM reservas WHERE solicitud_id='paid-past'"))[0].estado,'FINALIZADA');
    assert.equal(await status('paid-past'),'APROBADA');
    assert.equal(await status('conflict'),'RECHAZADA');assert.equal(await status('adjacent'),'PENDIENTE_APROBACION');
    console.log('[OK] Vencimientos, finalización, conflictos y períodos contiguos');
    await assert.rejects(cancelUnpaidBooking(runner.manager,'cancel','otro'),{status:404});
    await assert.rejects(cancelUnpaidBooking(runner.manager,'paid-future','client'),{status:400});
    await assert.rejects(cancelUnpaidBooking(runner.manager,'review','client'),{status:400});
    await cancelUnpaidBooking(runner.manager,'cancel','client');
    await cancelUnpaidBooking(runner.manager,'pending','client');
    assert.equal(await status('cancel'),'CANCELADA');assert.equal(await hold('cancel'),'LIBERADA');assert.equal(await status('pending'),'CANCELADA');
    assert.equal((await runner.query("SELECT COUNT(*)::int AS n FROM auditoria_acciones"))[0].n,2);
    console.log('[OK] Cancelación propia, liberación y protección de pagos confirmados o en revisión');
    await runner.query("UPDATE usuarios SET estado_verificacion='REVOCADA' WHERE id_usuario='owner'");
    await refreshSpaceLifecycle(runner.manager,'e');
    assert.equal(await status('adjacent'),'RECHAZADA');assert.equal(await status('review'),'APROBADA');
    assert.equal((await runner.query("SELECT estado FROM reservas WHERE solicitud_id='paid-future'"))[0].estado,'CONFIRMADA');
    console.log('[OK] Propietario no habilitado: pendientes rechazadas, compromisos vigentes conservados');
    console.log('Todas las pruebas del ciclo de reservas completadas.');
  }finally{
    if(runner.isTransactionActive)await runner.rollbackTransaction();
    await runner.release();await AppDataSource.destroy();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
