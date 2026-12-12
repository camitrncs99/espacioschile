import { decodeTaxPdf, TributaryController } from './tributary.controller';
import { DataSource } from 'typeorm';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

describe('Acreditación tributaria académica', () => {
  const pdf='data:application/pdf;base64,'+Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64');
  const person=(role:RoleName)=>({id:'user',usuarioRoles:[{rol:{nombre:role}}]}) as Usuario;
  const previous=process.env.SII_DEMO;
  beforeEach(()=>{process.env.SII_DEMO='true';});
  afterAll(()=>{if(previous===undefined)delete process.env.SII_DEMO;else process.env.SII_DEMO=previous;});
  it('acepta formato PDF y rechaza archivos inválidos',()=>{
    expect(decodeTaxPdf(pdf)).toBeInstanceOf(Buffer);
    expect(()=>decodeTaxPdf('data:application/pdf;base64,YQ==')).toThrow();
    expect(()=>decodeTaxPdf(undefined)).toThrow();
  });
  it('impide que un cliente consulte documentos administrativos',async()=>{
    const db={query:jest.fn()} as unknown as DataSource;
    await expect(new TributaryController(db).document(person(RoleName.CLIENTE),'id')).rejects.toThrow('Acceso exclusivo');
    expect(db.query).not.toHaveBeenCalled();
  });
  it('requiere confirmación de prueba',async()=>{
    const db={transaction:jest.fn()} as unknown as DataSource;
    await expect(new TributaryController(db).request(person(RoleName.CLIENTE),{documento:pdf})).rejects.toThrow('ficticio');
    expect(db.transaction).not.toHaveBeenCalled();
  });
  it('rechaza decisiones sin motivo suficiente',async()=>{
    const db={transaction:jest.fn()} as unknown as DataSource;
    await expect(new TributaryController(db).decide(person(RoleName.ADMINISTRADOR),'id',{estado:'RECHAZADA'})).rejects.toThrow('motivo');
  });
  it('crea solicitud pendiente sin exigir KYC ni asignar un rol',async()=>{
    const query=jest.fn().mockResolvedValueOnce([{estado_cuenta:'ACTIVA'}]).mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([{id:'tax',estado:'PENDIENTE_REVISION'}]).mockResolvedValueOnce([]);
    const db={transaction:async fn=>fn({query})} as unknown as DataSource;
    const result=await new TributaryController(db).request(person(RoleName.CLIENTE),{documento:pdf,soloPrueba:true});
    expect(result.estado).toBe('PENDIENTE_REVISION');
    expect(query.mock.calls.some(([sql])=>sql.includes('INSERT INTO usuarios_roles'))).toBe(false);
  });
  it('habilita propietario solo al aprobar una solicitud pendiente',async()=>{
    const query=jest.fn().mockResolvedValueOnce([{usuario_id:'client'}]).mockResolvedValueOnce([{estado_cuenta:'ACTIVA'}]).mockResolvedValueOnce([{estado:'PENDIENTE_REVISION'}]).mockResolvedValueOnce([{id_rol:'owner'}]).mockResolvedValue([]);
    const db={transaction:async fn=>fn({query})} as unknown as DataSource;
    const result=await new TributaryController(db).decide(person(RoleName.ADMINISTRADOR),'tax',{estado:'APROBADA'});
    expect(result.estado).toBe('APROBADA');
    expect(query.mock.calls.some(([sql,args])=>sql.includes('INSERT INTO usuarios_roles')&&args[0]==='client')).toBe(true);
  });
});
