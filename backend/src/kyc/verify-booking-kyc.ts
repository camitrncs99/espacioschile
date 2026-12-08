// Exercises the exact SQL used by the KYC workflow in temporary tables.
// Existing users, bookings and evidence are never modified.
import { strict as assert } from 'assert';
import { AppDataSource } from '../database/data-source';
import { attachBookingEvidence, expireBookingKyc, resolveBookingEvidence } from './booking-kyc';

async function main() {
  await AppDataSource.initialize();
  const runner = AppDataSource.createQueryRunner();
  try {
    await runner.connect();
    await runner.startTransaction();
    await runner.query(`CREATE TEMP TABLE solicitudes_arriendo (
      id_solicitud text PRIMARY KEY, cliente_id text, publicacion_id text,
      estado text, kyc_etapa text, kyc_vence_en timestamptz,
      verificacion_id text, fecha_decision timestamptz, motivo_rechazo text
    ) ON COMMIT DROP`);
    await runner.query('CREATE TEMP TABLE publicaciones (id_publicacion text, espacio_id text) ON COMMIT DROP');
    await runner.query('CREATE TEMP TABLE espacios (id_espacio text, propietario_id text) ON COMMIT DROP');
    await runner.query('SET LOCAL search_path TO pg_temp,public');
    await runner.query("INSERT INTO espacios VALUES ('space1','owner1'),('space2','owner2')");
    await runner.query("INSERT INTO publicaciones VALUES ('pub1','space1'),('pub2','space2')");
    const insert = (id: string, client: string, pub: string, stage: string, expired = false) =>
      runner.query(`INSERT INTO solicitudes_arriendo (id_solicitud,cliente_id,publicacion_id,estado,kyc_etapa,kyc_vence_en)
      VALUES ($1,$2,$3,'EN_VERIFICACION_KYC',$4,clock_timestamp()+$5::interval)`, [id,client,pub,stage,expired?'-1 hour':'48 hours']);
    const row = async (id: string) => (await runner.query('SELECT *,EXTRACT(EPOCH FROM (kyc_vence_en-clock_timestamp()))/3600 AS hours_left FROM solicitudes_arriendo WHERE id_solicitud=$1',[id]))[0];
    await insert('a','client1','pub1','ESPERANDO_ENVIO_1');
    await insert('b','client1','pub1','ESPERANDO_ENVIO_1',true);
    await insert('c','client2','pub2','ESPERANDO_ENVIO_1',true);
    await attachBookingEvidence(runner.manager,'client1','verification1');
    assert.equal((await row('a')).kyc_etapa,'EN_REVISION_1');
    assert.equal((await row('a')).kyc_vence_en,null);
    assert.equal((await row('b')).estado,'EXPIRADA');
    assert.equal((await row('c')).estado,'EN_VERIFICACION_KYC');
    console.log('[OK] Envío oportuno vinculado; envío tardío no reabre la solicitud');
    await expireBookingKyc(runner.manager,{ownerId:'owner1'});
    assert.equal((await row('a')).kyc_etapa,'EN_REVISION_1');
    assert.equal((await row('c')).estado,'EN_VERIFICACION_KYC');
    await expireBookingKyc(runner.manager,{ownerId:'owner2'});
    assert.equal((await row('c')).kyc_etapa,'PLAZO_VENCIDO');
    console.log('[OK] Revisión sin vencimiento y expiración acotada al propietario');
    await resolveBookingEvidence(runner.manager,'client1','verification1',false);
    const correction = await row('a');
    assert.equal(correction.kyc_etapa,'ESPERANDO_REENVIO_2');
    assert.ok(Number(correction.hours_left)>23.9 && Number(correction.hours_left)<=24);
    await attachBookingEvidence(runner.manager,'client1','verification2');
    assert.equal((await row('a')).kyc_etapa,'EN_REVISION_2');
    assert.equal((await row('a')).kyc_vence_en,null);
    await resolveBookingEvidence(runner.manager,'client1','verification2',false);
    assert.equal((await row('a')).estado,'RECHAZADA');
    assert.equal((await row('a')).kyc_etapa,'RECHAZADA_DEFINITIVA');
    console.log('[OK] Corrección de 24 h, segunda revisión y rechazo definitivo');
    await insert('d','client3','pub1','ESPERANDO_ENVIO_1');
    await attachBookingEvidence(runner.manager,'client3','verification3');
    await resolveBookingEvidence(runner.manager,'client3','verification3',true);
    assert.equal((await row('d')).estado,'PENDIENTE_APROBACION');
    assert.equal((await row('d')).kyc_etapa,'APROBADA');
    await insert('e','client4','pub1','ESPERANDO_REENVIO_2');
    await attachBookingEvidence(runner.manager,'client4','verification4');
    await resolveBookingEvidence(runner.manager,'client4','verification4',true);
    assert.equal((await row('e')).estado,'PENDIENTE_APROBACION');
    console.log('[OK] Aprobación de identidad en ambos intentos vuelve a decisión del propietario');
    await insert('f','client5','pub1','ESPERANDO_REENVIO_2',true);
    await attachBookingEvidence(runner.manager,'client5','verification5');
    assert.equal((await row('f')).kyc_etapa,'PLAZO_VENCIDO');
    console.log('[OK] Segundo plazo vencido no reabre la solicitud');
    console.log('Todas las pruebas SQL de KYC completadas.');
  } finally {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    await runner.release();
    await AppDataSource.destroy();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
