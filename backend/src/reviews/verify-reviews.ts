// Pruebas de RF-141 a RF-147 mediante tablas temporales, sin alterar el MVP.
import { strict as assert } from 'assert';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../database/data-source';
import { ReviewsService, validateReview } from './reviews.service';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

const account=(id:string,role:RoleName)=>({id,usuarioRoles:[{rol:{nombre:role}}]} as unknown as Usuario);
async function main(){
  await AppDataSource.initialize();
  const runner=AppDataSource.createQueryRunner();await runner.connect();await runner.startTransaction();
  try{
    await runner.query(`
      CREATE TEMP TABLE usuarios(id_usuario text,nombres text,apellidos text,estado_verificacion text,estado_cuenta text) ON COMMIT DROP;
      CREATE TEMP TABLE roles(id_rol text,nombre text) ON COMMIT DROP;
      CREATE TEMP TABLE usuarios_roles(usuario_id text,rol_id text) ON COMMIT DROP;
      CREATE TEMP TABLE perfiles(usuario_id text,descripcion text,foto_perfil_url text) ON COMMIT DROP;
      CREATE TEMP TABLE espacios(id_espacio text,propietario_id text) ON COMMIT DROP;
      CREATE TEMP TABLE publicaciones(id_publicacion text,espacio_id text,estado text,titulo text) ON COMMIT DROP;
      CREATE TEMP TABLE solicitudes_arriendo(id_solicitud text,cliente_id text,publicacion_id text) ON COMMIT DROP;
      CREATE TEMP TABLE pagos(id_pago text,estado text) ON COMMIT DROP;
      CREATE TEMP TABLE reservas(id_reserva text,solicitud_id text,espacio_id text,pago_id text,estado text,fin timestamptz) ON COMMIT DROP;
      CREATE TEMP TABLE valoraciones(id_valoracion text DEFAULT md5(random()::text),reserva_id text,autor_id text,destinatario_id text,espacio_id text,puntuacion smallint,comentario text,visible boolean,motivo_ocultacion text,UNIQUE(reserva_id,autor_id)) ON COMMIT DROP;
      CREATE TEMP TABLE auditoria_acciones(actor_id text,entidad text,identificador_objeto text,accion text,detalle jsonb,fecha timestamptz DEFAULT clock_timestamp()) ON COMMIT DROP;
      INSERT INTO usuarios VALUES ('client','Cliente','Demo','VERIFICADO','ACTIVA'),('owner','Propietario','Demo','VERIFICADO','ACTIVA'),('other','Otro','Demo','NO_VERIFICADO','ACTIVA'),('admin','Admin','Demo','VERIFICADO','ACTIVA');
      INSERT INTO roles VALUES ('c','cliente'),('o','propietario'),('a','administrador');
      INSERT INTO usuarios_roles VALUES ('client','c'),('owner','c'),('owner','o'),('other','c'),('admin','a');
      INSERT INTO perfiles VALUES ('owner','Perfil público',NULL);
      INSERT INTO espacios VALUES ('e','owner');
      INSERT INTO publicaciones VALUES ('pub','e','APROBADA','Oficina');
      INSERT INTO solicitudes_arriendo VALUES ('s','client','pub'),('s2','client','pub');
      INSERT INTO pagos VALUES ('p','APROBADO'),('p2','APROBADO');
      INSERT INTO reservas VALUES ('r','s','e','p','FINALIZADA',NOW()-INTERVAL '1 hour'),('future','s2','e','p2','CONFIRMADA',NOW()+INTERVAL '1 day');
    `);
    const service=new ReviewsService({manager:runner.manager,query:runner.query.bind(runner),transaction:runner.manager.transaction.bind(runner.manager)} as unknown as DataSource);
    const client=account('client',RoleName.CLIENTE),owner=account('owner',RoleName.PROPIETARIO),other=account('other',RoleName.CLIENTE),admin=account('admin',RoleName.ADMINISTRADOR);
    assert.throws(()=>validateReview({puntuacion:0}));assert.throws(()=>validateReview({puntuacion:6}));assert.throws(()=>validateReview({puntuacion:'5'}));
    await assert.rejects(service.mine('future',client),{status:400});await assert.rejects(service.mine('r',other),{status:404});
    const first=await service.save('r',client,{puntuacion:5,comentario:'Excelente'},false);
    await assert.rejects(service.save('r',client,{puntuacion:4},false),{status:409});
    await service.save('r',owner,{puntuacion:4},false);
    assert.equal((await service.space('pub')).propietario.promedio,5);assert.equal((await service.space('pub')).promedio,5);assert.equal((await service.profile('owner')).cantidad,1);
    assert.equal((await service.profile('client')).promedio,4);assert.equal((await service.space('pub')).cantidad,1);
    await assert.rejects(service.profile('admin'),{status:404});
    console.log('[OK] Reserva finalizada, participantes, puntuación, duplicados y promedios públicos');
    await service.save('r',client,{puntuacion:3,comentario:'Actualizada'},true);
    assert.equal((await service.space('pub')).promedio,3);
    await assert.rejects(service.adminList(client),{status:403});await assert.rejects(service.hide(first.id,admin,{motivo:'corto'}),{status:400});
    await service.hide(first.id,admin,{motivo:'Incumple las condiciones de uso'});
    assert.equal((await service.space('pub')).propietario.cantidad,0);assert.equal((await service.space('pub')).cantidad,0);assert.equal((await service.profile('owner')).cantidad,0);
    assert.equal((await service.save('r',client,{puntuacion:5},true)).visible,false);
    await service.remove('r',client);assert.equal((await service.mine('r',client)).valoracion,null);
    assert.equal((await service.save('r',client,{puntuacion:5},false)).visible,false);
    assert.equal((await service.space('pub')).cantidad,0);
    await service.remove('r',owner);assert.equal((await service.profile('client')).cantidad,0);
    assert.equal((await service.adminList(admin)).length,1);
    console.log('[OK] Edición, eliminación, ocultación auditada y no reaparición tras recrear');
    console.log('Todas las pruebas de valoraciones completadas.');
  }finally{if(runner.isTransactionActive)await runner.rollbackTransaction();await runner.release();await AppDataSource.destroy()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
