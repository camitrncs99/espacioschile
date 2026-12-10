// Prueba consultas y control de acceso con tablas temporales: no altera datos del MVP.
import { strict as assert } from 'assert';
import { AppDataSource } from '../database/data-source';
import { adminPayments, ownerPayments } from './payment-reports';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

const account = (id:string, role:RoleName) => ({id,usuarioRoles:[{rol:{nombre:role}}]} as unknown as Usuario);

async function main() {
  await AppDataSource.initialize();
  const runner=AppDataSource.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();
  try {
    // Las tablas temporales ocultan las tablas reales solo dentro de esta conexión.
    await runner.query(`CREATE TEMP TABLE usuarios(id_usuario text,email text) ON COMMIT DROP;
      CREATE TEMP TABLE espacios(id_espacio text,propietario_id text) ON COMMIT DROP;
      CREATE TEMP TABLE publicaciones(id_publicacion text,espacio_id text,titulo text) ON COMMIT DROP;
      CREATE TEMP TABLE solicitudes_arriendo(id_solicitud text,publicacion_id text,cliente_id text,estado text,inicio timestamptz,fin timestamptz) ON COMMIT DROP;
      CREATE TEMP TABLE pagos(id_pago text,solicitud_id text,orden_compra text,monto numeric,estado text,fecha_inicio timestamptz,fecha_resultado timestamptz,token_webpay text) ON COMMIT DROP;
      CREATE TEMP TABLE reservas(id_reserva text,solicitud_id text,pago_id text,espacio_id text,inicio timestamptz,fin timestamptz,estado text,fecha_confirmacion timestamptz,importe_bruto numeric,comision numeric,importe_neto numeric) ON COMMIT DROP;
      CREATE TEMP TABLE comprobantes(reserva_id text,pago_id text,folio text,fecha_emision timestamptz,leyenda_prueba text) ON COMMIT DROP;`);
    await runner.query(`INSERT INTO usuarios VALUES ('owner1','owner1@test'),('owner2','owner2@test'),('client','client@test');
      INSERT INTO espacios VALUES ('e1','owner1'),('e2','owner2');
      INSERT INTO publicaciones VALUES ('pub1','e1','Sala uno'),('pub2','e2','Sala dos');
      INSERT INTO solicitudes_arriendo VALUES ('s1','pub1','client','APROBADA',NOW(),NOW()+INTERVAL '1 hour'),('s2','pub2','client','APROBADA',NOW(),NOW()+INTERVAL '1 hour'),('s3','pub1','client','EXPIRADA',NOW(),NOW()+INTERVAL '1 hour');
      INSERT INTO pagos VALUES ('p1','s1','WP-1',75000,'APROBADO',NOW(),NOW(),'token-privado'),
      ('p2','s2','WP-2',100000,'APROBADO',NOW(),NOW(),'token-privado'),
      ('p3','s3','WP-3',50000,'REVISION_ADMIN',NOW(),NOW(),'token-privado'),
      ('p4','s1','WP-4',75000,'RECHAZADO',NOW(),NOW(),'token-privado');
      INSERT INTO reservas VALUES ('r1','s1','p1','e1',NOW(),NOW()+INTERVAL '1 hour','CONFIRMADA',NOW(),75000,11250,63750),
      ('r2','s2','p2','e2',NOW(),NOW()+INTERVAL '1 hour','FINALIZADA',NOW(),100000,10000,90000);
      INSERT INTO comprobantes VALUES ('r1','p1','FOLIO-1',NOW(),'SIN COBRO REAL');`);
    const one=await ownerPayments(runner.manager,account('owner1',RoleName.PROPIETARIO));
    assert.equal(one.length,1);
    assert.equal(one[0].reserva_id,'r1');
    assert.equal(Number(one[0].importe_bruto),75000);
    assert.equal(Number(one[0].comision),11250);
    assert.equal(Number(one[0].importe_neto),63750);
    assert.equal(one[0].folio,'FOLIO-1');
    const two=await ownerPayments(runner.manager,account('owner2',RoleName.PROPIETARIO));
    assert.equal(two.length,1);assert.equal(two[0].reserva_id,'r2');
    // El reporte debe respetar también el importe histórico calculado al 10 %.
    assert.equal(Number(two[0].comision),10000);
    assert.equal(Number(two[0].importe_neto),90000);
    assert.equal((await ownerPayments(runner.manager,account('other',RoleName.PROPIETARIO))).length,0);
    console.log('[OK] Propietarios aislados, bruto, comisión, neto y comprobante');
    const all=await adminPayments(runner.manager,account('admin',RoleName.ADMINISTRADOR));
    assert.equal(all.length,4);
    assert.equal(all.find(p=>p.pago_id==='p3').reserva_id,null);
    assert.equal(all.find(p=>p.pago_id==='p3').estado_pago,'REVISION_ADMIN');
    assert.ok(all.every(p=>!('token_webpay' in p)));
    console.log('[OK] Administrador ve intentos rechazados, en revisión y aprobados sin tokens');
    await assert.rejects(ownerPayments(runner.manager,account('client',RoleName.CLIENTE)),{status:403});
    await assert.rejects(adminPayments(runner.manager,account('owner1',RoleName.PROPIETARIO)),{status:403});
    await assert.rejects(adminPayments(runner.manager,account('client',RoleName.CLIENTE)),{status:403});
    console.log('[OK] Control de acceso a ambos reportes');
    console.log('Todas las pruebas de reportes de pagos completadas.');
  } finally {
    if(runner.isTransactionActive)await runner.rollbackTransaction();
    await runner.release();
    await AppDataSource.destroy();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
