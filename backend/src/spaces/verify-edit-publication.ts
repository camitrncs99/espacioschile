// Pruebas de integración en la BD configurada. Toda la prueba se revierte.
import { strict as assert } from 'assert';
import { AppDataSource } from '../database/data-source';
import { issueLocationToken } from './geocoding';
import { SpacesService } from './spaces.service';
import { Espacio } from './entities/space.entity';
import { Publicacion, PricingModality, PublicationStatus } from './entities/publication.entity';
import { Fotografia } from './entities/space-image.entity';
import { EspacioAmenidad } from './entities/space-amenity.entity';
import { TipoEspacio } from './entities/space-type.entity';
import { Usuario } from '../users/entities/user.entity';

const photoA = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDzOiiivWPNP//Z';
const photoB = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDiaKKKD50//9k=';

async function main() {
  await AppDataSource.initialize();
  const runner = AppDataSource.createQueryRunner();
  try {
    await runner.connect();
    await runner.startTransaction();
    const m = runner.manager;
    const users = m.getRepository(Usuario);
    const account = (email:string) => users.findOne({where:{email},relations:['usuarioRoles','usuarioRoles.rol']});
    const owner = await account('propietario.prueba@espacioschile.test');
    const admin = await account('admin.prueba@espacioschile.test');
    const client = await account('cliente.prueba@espacioschile.test');
    assert(owner && admin && client, 'Se requieren las tres cuentas demo');
    const [type] = await m.getRepository(TipoEspacio).find({take:1});
    assert(type,'Se requiere catálogo maestro');
    const service = new SpacesService(m.getRepository(Espacio),m.getRepository(Publicacion),m.getRepository(Fotografia),m.getRepository(EspacioAmenidad));
    const created = await service.create({
      title:'Edición temporal', description:'Prueba que será revertida', tipoId:type.id,
      region:'Región Metropolitana', commune:'Santiago', addressStreet:'Dirección ficticia 123',
      locationToken:issueLocationToken(owner.id,{region:'Región Metropolitana',commune:'Santiago',addressStreet:'Dirección ficticia 123'},{lat:-33.45,lng:-70.66}),surfaceM2:40,capacityPeople:8,
      pricingMode:PricingModality.HORA,unitPrice:10000,amenityIds:[],images:[photoA],
    },owner);
    const id = created.id;
    let draft = await service.editDetails(id,owner);
    await service.moderate(id,{estado:PublicationStatus.APROBADA,version:draft.version},admin);
    draft = await service.editDetails(id,owner);
    assert.equal(draft.estado,PublicationStatus.APROBADA);
    const foreignOwner = {...owner,id:admin.id} as Usuario; // identidad distinta con capacidad de propietario para probar aislamiento
    await assert.rejects(()=>service.editDetails(id,{...client,usuarioRoles:[]}),/autorización/);
    await assert.rejects(()=>service.editDetails(id,foreignOwner),/publicación propia/);
    await assert.rejects(()=>service.editPublication(id,draft,foreignOwner),/publicación propia/);
    console.log('[OK] Aislamiento entre propietarios y control de roles');
    await assert.rejects(()=>service.editPublication(id,{...draft,images:[]},owner),/1 y 5/);
    await assert.rejects(()=>service.editPublication(id,{...draft,images:Array(6).fill(photoA)},owner),/1 y 5/);
    await assert.rejects(()=>service.editPublication(id,{...draft,images:['https://example.invalid/new.jpg']},owner),/JPEG/);
    const noChange=await service.editPublication(id,draft,owner);
    assert.equal(noChange.changed,false);
    const oldVersion=draft.version;
    const result=await service.editPublication(id,{...draft,title:'Edición validada',unitPrice:15000,images:[photoB,photoA]},owner);
    assert.equal(result.estado,PublicationStatus.PENDIENTE_REVISION);
    await assert.rejects(()=>service.findPublic(id),/no disponible/);
    await assert.rejects(()=>service.editPublication(id,draft,owner),/cambió/);
    await assert.rejects(()=>service.moderate(id,{estado:PublicationStatus.APROBADA,version:oldVersion},admin),/cambió/);
    draft=await service.editDetails(id,owner);
    assert.deepEqual(draft.images,[photoB,photoA]);assert.equal(draft.unitPrice,15000);
    await service.moderate(id,{estado:PublicationStatus.APROBADA,version:draft.version},admin);
    assert.equal((await service.findPublic(id)).titulo,'Edición validada');
    console.log('[OK] Validación de fotografías, portada, precio, concurrencia y nueva moderación');
    await m.query(`INSERT INTO solicitudes_arriendo(publicacion_id,cliente_id,inicio,fin,proposito,cantidad_unidades,importe_total,estado)
      VALUES ($1,$2,NOW()+INTERVAL '2 days',NOW()+INTERVAL '2 days 1 hour','Prueba edición',1,15000,'PENDIENTE_APROBACION')`,[id,client.id]);
    draft=await service.editDetails(id,owner);
    assert.equal(draft.locked,true);
    await assert.rejects(()=>service.editPublication(id,{...draft,unitPrice:20000},owner),/compromisos/);
    await service.editPublication(id,{...draft,description:'Descripción corregida',images:[photoA]},owner);
    const [request]=await m.query('SELECT estado,importe_total FROM solicitudes_arriendo WHERE publicacion_id=$1',[id]);
    assert.equal(request.estado,'PENDIENTE_APROBACION');assert.equal(Number(request.importe_total),15000);
    const final=await service.editDetails(id,owner);
    assert.equal(final.unitPrice,15000);assert.deepEqual(final.images,[photoA]);
    const audit=await m.query("SELECT 1 FROM auditoria_acciones WHERE identificador_objeto=$1 AND accion='EDITAR_PUBLICACION'",[id]);
    assert.equal(audit.length,2);
    console.log('[OK] Historial protegido y auditoría de cambios; no se alteran solicitudes');
    console.log('Todas las pruebas de edición completadas.');
  } finally {
    if(runner.isTransactionActive) await runner.rollbackTransaction();
    await runner.release();
    await AppDataSource.destroy();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
