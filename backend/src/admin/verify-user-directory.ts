// Usa tablas temporales y rollback: no suspende ninguna cuenta real del MVP.
import { strict as assert } from 'assert';
import { AppDataSource } from '../database/data-source';
import { AccountStatus, Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';
import { enforceAccountAccess } from '../auth/guards/jwt-auth.guard';
import { userDirectory,userDetail,changeAccountStatus } from './user-directory';

function account(id:string,role:RoleName,estadoCuenta=AccountStatus.ACTIVA) {
  return {id,estadoCuenta,usuarioRoles:[{rol:{nombre:role}}]} as unknown as Usuario;
}
async function main(){
  const admin=account('admin',RoleName.ADMINISTRADOR),client=account('client',RoleName.CLIENTE);
  const suspended=account('client',RoleName.CLIENTE,AccountStatus.SUSPENDIDA);
  const suspendedOwner=account('owner',RoleName.PROPIETARIO,AccountStatus.SUSPENDIDA);
  assert.doesNotThrow(()=>enforceAccountAccess(client,false));
  for(const user of [suspended,suspendedOwner]){
    assert.throws(()=>enforceAccountAccess(user,false),{status:403});
    assert.doesNotThrow(()=>enforceAccountAccess(user,true));
  }
  assert.throws(()=>enforceAccountAccess(account('admin',RoleName.ADMINISTRADOR,AccountStatus.SUSPENDIDA),true),{status:403});
  console.log('[OK] Acceso restringido: denegación por defecto, lectura y soporte autorizados');

  await AppDataSource.initialize();
  const runner=AppDataSource.createQueryRunner();await runner.connect();await runner.startTransaction();
  try{
    await runner.query(`
      CREATE TEMP TABLE usuarios(id_usuario text PRIMARY KEY,nombres text,apellidos text,email text,rut text,telefono text,estado_cuenta text,estado_verificacion text,fecha_registro timestamptz DEFAULT NOW(),password_hash text) ON COMMIT DROP;
      CREATE TEMP TABLE roles(id_rol text,nombre text) ON COMMIT DROP;
      CREATE TEMP TABLE usuarios_roles(usuario_id text,rol_id text) ON COMMIT DROP;
      CREATE TEMP TABLE espacios(id_espacio text,propietario_id text) ON COMMIT DROP;
      CREATE TEMP TABLE solicitudes_arriendo(id_solicitud text,cliente_id text) ON COMMIT DROP;
      CREATE TEMP TABLE reservas(id_reserva text,solicitud_id text,espacio_id text,estado text) ON COMMIT DROP;
      CREATE TEMP TABLE auditoria_acciones(actor_id text,entidad text,identificador_objeto text,accion text,detalle jsonb,fecha timestamptz DEFAULT clock_timestamp()) ON COMMIT DROP;
      INSERT INTO usuarios(id_usuario,nombres,apellidos,email,rut,estado_cuenta,estado_verificacion,password_hash)
        VALUES ('admin','Admin','Demo','admin@test','1','ACTIVA','VERIFICADO','private'),('client','Cliente','Demo','client@test','2','ACTIVA','NO_VERIFICADO','private'),('owner','Propietario','Demo','owner@test','3','ACTIVA','VERIFICADO','private'),('admin2','Admin','Dos','admin2@test','4','ACTIVA','VERIFICADO','private');
      INSERT INTO roles VALUES ('a','administrador'),('c','cliente'),('o','propietario');
      INSERT INTO usuarios_roles VALUES ('admin','a'),('admin2','a'),('client','c'),('owner','c'),('owner','o');
      INSERT INTO espacios VALUES ('space','owner');
      INSERT INTO solicitudes_arriendo VALUES ('request','client');
      INSERT INTO reservas VALUES ('reservation','request','space','CONFIRMADA');
    `);
    const manager=runner.manager;
    const list=await userDirectory(manager,admin);assert.equal(list.length,4);
    assert.deepEqual(list.find((u:any)=>u.id==='owner').roles,['cliente','propietario']);
    assert.ok(list.every((u:any)=>!('password_hash' in u)&&!('rut' in u)));
    await assert.rejects(userDirectory(manager,client),{status:403});
    await assert.rejects(userDetail(manager,client,'owner'),{status:403});
    await assert.rejects(changeAccountStatus(manager,client,'owner',{estado:'SUSPENDIDA',motivo:'Prueba académica'}),{status:403});
    await assert.rejects(changeAccountStatus(manager,admin,'admin',{estado:'SUSPENDIDA',motivo:'Prueba académica'}),{status:403});
    await assert.rejects(changeAccountStatus(manager,admin,'admin2',{estado:'SUSPENDIDA',motivo:'Prueba académica'}),{status:403});
    await assert.rejects(changeAccountStatus(manager,admin,'client',{estado:'SUSPENDIDA',motivo:''}),{status:400});
    console.log('[OK] Directorio, roles, datos mínimos y protección administrativa');
    const detail=await userDetail(manager,admin,'client');
    assert.equal(detail.reservas_cliente,1);assert.ok(!('password_hash' in detail));
    assert.equal((await userDetail(manager,admin,'owner')).reservas_propietario,1);
    await changeAccountStatus(manager,admin,'client',{estado:'SUSPENDIDA',motivo:'Suspensión de prueba'});
    const after=await userDetail(manager,admin,'client');
    assert.equal(after.estado_cuenta,'SUSPENDIDA');assert.equal(after.historial_estado[0].motivo,'Suspensión de prueba');
    assert.equal(after.reservas_cliente,1);
    assert.equal((await manager.query('SELECT estado FROM reservas'))[0].estado,'CONFIRMADA');
    await assert.rejects(changeAccountStatus(manager,admin,'client',{estado:'SUSPENDIDA',motivo:'Acción repetida'}),{status:409});
    await changeAccountStatus(manager,admin,'client',{estado:'ACTIVA',motivo:'Rehabilitación de prueba'});
    assert.equal((await userDetail(manager,admin,'client')).estado_cuenta,'ACTIVA');
    assert.equal((await userDetail(manager,admin,'client')).historial_estado.length,2);
    console.log('[OK] Suspensión, rehabilitación, auditoría y reservas confirmadas intactas');
  } finally{await runner.rollbackTransaction();await runner.release();await AppDataSource.destroy();}
}
main().then(()=>console.log('Todas las pruebas del directorio de usuarios completadas.')).catch(e=>{console.error(e);process.exitCode=1});
