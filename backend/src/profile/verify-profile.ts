// Pruebas aisladas: tablas temporales, sin modificar las cuentas del MVP.
import { strict as assert } from 'assert';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../database/data-source';
import { ProfileService, validateProfile } from './profile.service';
import { ReviewsService } from '../reviews/reviews.service';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDxiiiivUPPP//Z';
const account=(id:string,role:RoleName)=>({id,usuarioRoles:[{rol:{nombre:role}}]} as unknown as Usuario);

async function main() {
  assert.deepEqual(validateProfile({telefono:' +56 9 1234 5678 ',descripcion:' Hola ',foto:null}),{telefono:'+56 9 1234 5678',descripcion:'Hola',foto:null});
  for(const body of [{email:'otro@test'},{rut:'nuevo'},{roles:['administrador']},{id:'other'},{estado_verificacion:'VERIFICADO'},{telefono:'abc'},{descripcion:'x'.repeat(1001)},{foto:'data:image/svg+xml;base64,AAAA'},{foto:'data:image/jpeg;base64,AAAA'}])
    assert.throws(()=>validateProfile(body),{status:400});
  assert.equal(validateProfile({foto:photo}).foto,photo);
  console.log('[OK] Campos permitidos, identidad protegida, teléfono y formato de fotografía');

  await AppDataSource.initialize();
  const runner=AppDataSource.createQueryRunner();await runner.connect();await runner.startTransaction();
  try {
    await runner.query(`
      CREATE TEMP TABLE usuarios(id_usuario text PRIMARY KEY,nombres text,apellidos text,email text,rut text,telefono text,genero text,nacionalidad text,fecha_nacimiento date,estado_verificacion text,estado_cuenta text) ON COMMIT DROP;
      CREATE TEMP TABLE perfiles(usuario_id text PRIMARY KEY,descripcion text,foto_perfil_url text) ON COMMIT DROP;
      CREATE TEMP TABLE roles(id_rol text,nombre text) ON COMMIT DROP;
      CREATE TEMP TABLE usuarios_roles(usuario_id text,rol_id text) ON COMMIT DROP;
      CREATE TEMP TABLE valoraciones(id_valoracion text,destinatario_id text,autor_id text,puntuacion smallint,comentario text,visible boolean) ON COMMIT DROP;
      INSERT INTO usuarios VALUES ('client','Cliente','Demo','client@test','demo1',NULL,NULL,'Chilena','1995-01-01','NO_VERIFICADO','ACTIVA'),('other','Otro','Demo','other@test','demo2',NULL,NULL,'Chilena','1995-01-01','VERIFICADO','ACTIVA');
      INSERT INTO roles VALUES ('c','cliente');
      INSERT INTO usuarios_roles VALUES ('client','c'),('other','c');
    `);
    const db={manager:runner.manager,query:runner.query.bind(runner),transaction:runner.manager.transaction.bind(runner.manager)} as unknown as DataSource;
    const service=new ProfileService(db),publicService=new ReviewsService(db);
    const client=account('client',RoleName.CLIENTE),other=account('other',RoleName.PROPIETARIO);
    const original=await service.me(client);
    assert.equal(original.email,'client@test');assert.equal(original.descripcion,null);
    const updated=await service.update(client,{telefono:'+56 9 1234 5678',descripcion:'Perfil ficticio',foto:photo});
    assert.equal(updated.email,original.email);assert.equal(updated.rut,original.rut);
    assert.equal(updated.foto,photo);assert.equal(updated.telefono,'+56 9 1234 5678');
    assert.equal((await service.me(other)).telefono,null);
    assert.throws(()=>service.update(client,{id:'other',telefono:'123456'}),{status:400});
    await assert.rejects(service.me(account('client',RoleName.ADMINISTRADOR)),{status:403});
    const visible=await publicService.profile('client');
    assert.equal(visible.foto,photo);assert.equal(visible.descripcion,'Perfil ficticio');
    for(const field of ['rut','email','telefono','fecha_nacimiento','password_hash']) assert.ok(!(field in visible));
    console.log('[OK] Actualización persistente, cuentas aisladas, campos privados fuera del perfil público');
    await service.update(client,{descripcion:'Otra descripción'});
    assert.equal((await service.me(client)).foto,photo);
    await service.update(client,{foto:null});
    assert.equal((await publicService.profile('client')).foto,null);
    console.log('[OK] Edición parcial y retiro de fotografía');
  } finally { await runner.rollbackTransaction();await runner.release();await AppDataSource.destroy(); }
}
main().then(()=>console.log('Todas las pruebas de perfil personal completadas.')).catch(error=>{console.error(error);process.exitCode=1});
