// Ejecuta el reporte contra tablas temporales; no modifica registros del MVP.
import { strict as assert } from 'assert';
import { AppDataSource } from '../database/data-source';
import { dashboardReport } from './dashboard-report';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

const account = (role:RoleName) => ({usuarioRoles:[{rol:{nombre:role}}]} as unknown as Usuario);
async function main(){
  await AppDataSource.initialize();
  const runner=AppDataSource.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();
  try{
    await runner.query(`
      CREATE TEMP TABLE usuarios(id_usuario text,estado_cuenta text,estado_verificacion text) ON COMMIT DROP;
      CREATE TEMP TABLE roles(id_rol text,nombre text) ON COMMIT DROP;
      CREATE TEMP TABLE usuarios_roles(usuario_id text,rol_id text) ON COMMIT DROP;
      CREATE TEMP TABLE publicaciones(estado text) ON COMMIT DROP;
      CREATE TEMP TABLE verificaciones_identidad(estado text) ON COMMIT DROP;
      CREATE TEMP TABLE solicitudes_arriendo(estado text) ON COMMIT DROP;
      CREATE TEMP TABLE pagos(id_pago text,estado text) ON COMMIT DROP;
      CREATE TEMP TABLE reservas(pago_id text,estado text,importe_bruto numeric,comision numeric) ON COMMIT DROP;
      CREATE TEMP TABLE incidencias_soporte(estado text) ON COMMIT DROP;
      CREATE TEMP TABLE auditoria_acciones(fecha timestamptz) ON COMMIT DROP;
      INSERT INTO usuarios VALUES ('a','ACTIVA','VERIFICADO'),('b','ACTIVA','NO_VERIFICADO'),('c','SUSPENDIDA','VERIFICADO');
      INSERT INTO roles VALUES ('o','propietario'),('c','cliente');
      INSERT INTO usuarios_roles VALUES ('a','o'),('a','c'),('b','c'),('c','o');
      INSERT INTO publicaciones VALUES ('APROBADA'),('PENDIENTE_REVISION');
      INSERT INTO verificaciones_identidad VALUES ('EN_VERIFICACION'),('VERIFICADO');
      INSERT INTO solicitudes_arriendo VALUES ('APROBADA'),('EN_VERIFICACION_KYC');
      INSERT INTO pagos VALUES ('p1','APROBADO'),('p2','REVISION_ADMIN'),('p3','APROBADO');
      INSERT INTO reservas VALUES ('p1','CONFIRMADA',75000,11250),('p3','CANCELADA',10000,1000);
      INSERT INTO incidencias_soporte VALUES ('ABIERTA'),('EN_REVISION'),('RESUELTA');
      INSERT INTO auditoria_acciones VALUES (NOW());
    `);
    const d=await dashboardReport(runner.manager,account(RoleName.ADMINISTRADOR));
    const expected={usuarios:3,propietarios_activos:1,usuarios_verificados:2,publicaciones:2,publicaciones_pendientes:1,publicaciones_aprobadas:1,kyc_pendientes:1,solicitudes:2,solicitudes_pendientes:1,reservas:2,reservas_confirmadas:1,transacciones:3,pagos_aprobados:2,pagos_revision:1,bruto_simulado:75000,comision_simulada:11250,incidencias_abiertas:2,incidencias_resueltas:1,eventos_auditoria:1};
    for(const [key,value] of Object.entries(expected))assert.equal(Number(d[key]),value,key);
    assert.ok(d.consultado_en);assert.ok(d.ultimo_evento);
    console.log('[OK] Indicadores de todos los módulos y exclusión de reservas canceladas del bruto simulado');
    await assert.rejects(dashboardReport(runner.manager,account(RoleName.CLIENTE)),{status:403});
    await assert.rejects(dashboardReport(runner.manager,account(RoleName.PROPIETARIO)),{status:403});
    console.log('[OK] Acceso exclusivo del administrador');
    console.log('Todas las pruebas del dashboard general completadas.');
  }finally{
    if(runner.isTransactionActive)await runner.rollbackTransaction();
    await runner.release();await AppDataSource.destroy();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
