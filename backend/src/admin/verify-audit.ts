// Prueba de consultas administrativas sobre tablas temporales; no modifica el MVP.
import { strict as assert } from 'assert';
import { AppDataSource } from '../database/data-source';
import { auditDetail,auditReport,bookingOverview,configuration } from './audit-report';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

const account=(nombre:RoleName)=>({id:'demo',usuarioRoles:[{rol:{nombre}}]} as unknown as Usuario);
async function main(){
  assert.deepEqual(auditDetail({estado:'APROBADA',motivo:'Prueba',token_webpay:'secreto',password:'secreto',documentos:{frente:'secreto'}}),{estado:'APROBADA',motivo:'Prueba'});
  assert.deepEqual(auditDetail({estado:{token:'secreto'},solicitudId:'sol'}),{solicitudId:'sol'});
  console.log('[OK] Filtrado de campos sensibles en el detalle');
  await AppDataSource.initialize();
  const runner=AppDataSource.createQueryRunner();await runner.connect();await runner.startTransaction();
  try{
    await runner.query(`
      CREATE TEMP TABLE usuarios(id_usuario text,nombres text,apellidos text) ON COMMIT DROP;
      CREATE TEMP TABLE auditoria_acciones(id_evento text,actor_id text,entidad text,identificador_objeto text,accion text,detalle jsonb,fecha timestamptz) ON COMMIT DROP;
      CREATE TEMP TABLE espacios(id_espacio text,propietario_id text,direccion_privada text) ON COMMIT DROP;
      CREATE TEMP TABLE publicaciones(id_publicacion text,espacio_id text,titulo text,modalidad text) ON COMMIT DROP;
      CREATE TEMP TABLE solicitudes_arriendo(id_solicitud text,publicacion_id text,cliente_id text,estado text,inicio timestamptz,fin timestamptz,importe_total numeric,fecha_solicitud timestamptz,cantidad_unidades integer,requiere_verificacion boolean,kyc_etapa text,fecha_decision timestamptz) ON COMMIT DROP;
      CREATE TEMP TABLE reservas(id_reserva text,solicitud_id text,estado text,inicio timestamptz,fin timestamptz,importe_bruto numeric,comision numeric,importe_neto numeric,fecha_confirmacion timestamptz,pago_id text,direccion_acordada text) ON COMMIT DROP;
      INSERT INTO usuarios VALUES ('admin','Admin','Demo'),('client','Cliente','Demo'),('owner','Propietario','Demo');
      INSERT INTO auditoria_acciones VALUES
      ('a','admin','usuarios','client','SUSPENDER_CUENTA','{"motivo":"Prueba","estado":"SUSPENDIDA","token":"secreto"}','2026-12-08 12:00:00+00'),
      ('b',NULL,'reservas','r','FINALIZAR_RESERVA','{}','2026-12-09 12:00:00+00');
      INSERT INTO espacios VALUES ('e','owner','Privada');
      INSERT INTO publicaciones VALUES ('p','e','Sala de prueba','HORA');
      INSERT INTO solicitudes_arriendo VALUES ('s','p','client','APROBADA',NOW(),NOW()+INTERVAL '1 hour',25000,NOW(),1,false,NULL,NOW());
      INSERT INTO reservas VALUES ('r','s','CONFIRMADA',NOW(),NOW()+INTERVAL '1 hour',25000,2500,22500,NOW(),'payment','Privada');
    `);
    const manager=runner.manager,admin=account(RoleName.ADMINISTRADOR),client=account(RoleName.CLIENTE);
    await assert.rejects(auditReport(manager,client,{}),{status:403});
    await assert.rejects(bookingOverview(manager,client,{}),{status:403});
    await assert.rejects(configuration(manager,client),{status:403});
    await assert.rejects(auditReport(manager,admin,{desde:'2026-02-30'}),{status:400});
    await assert.rejects(auditReport(manager,admin,{page:'0'}),{status:400});
    const all=await auditReport(manager,admin,{});
    assert.equal(all.total,2);assert.equal(all.registros[0].id,'b');assert.equal(all.registros[0].actor,null);
    const filtered=await auditReport(manager,admin,{q:'Admin Demo',entidad:'usuarios',accion:'SUSPENDER_CUENTA',desde:'2026-12-08',hasta:'2026-12-08'});
    assert.equal(filtered.total,1);assert.deepEqual(filtered.registros[0].detalle,{estado:'SUSPENDIDA',motivo:'Prueba'});
    assert.equal((await auditReport(manager,admin,{page:'2'})).registros.length,0);
    console.log('[OK] Acceso administrativo, filtros, rango horario, orden y paginación');
    const requests=await bookingOverview(manager,admin,{tipo:'solicitudes',q:'Sala'});
    assert.equal(requests.total,1);assert.equal(requests.registros[0].id,'s');
    const reservations=await bookingOverview(manager,admin,{tipo:'reservas',estado:'CONFIRMADA'});
    assert.equal(reservations.total,1);assert.equal(reservations.registros[0].id,'r');
    assert.equal(Number(reservations.registros[0].comision),2500);assert.ok(!('direccion_acordada' in reservations.registros[0]));
    assert.equal((await bookingOverview(manager,admin,{tipo:'reservas',estado:'CANCELADA'})).total,0);
    const config=await configuration(manager,admin);
    assert.equal(config.comision_porcentaje,10);assert.ok(!('password' in config)&&!('jwt_secret' in config));
    console.log('[OK] Consulta de solicitudes, reservas y configuración sin credenciales');
  }finally{await runner.rollbackTransaction();await runner.release();await AppDataSource.destroy()}
}
main().then(()=>console.log('Todas las pruebas de auditoría completadas.')).catch(e=>{console.error(e);process.exitCode=1});
