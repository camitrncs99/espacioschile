import { SpacesService } from './spaces.service';
import { Publicacion, PublicationStatus } from './entities/publication.entity';

function fixture(point: unknown) {
  const p = {
    id: 'publication', espacioId:'space', estado:PublicationStatus.APROBADA,
    espacio: { propietarioId:'owner', direccionPrivada:'Dirección privada', ubicacion:point, comuna:'Maipú', region:'Región Metropolitana' }
  } as unknown as Publicacion;
  const query = jest.fn().mockResolvedValueOnce([{estado_cuenta:'ACTIVA',estado_verificacion:'VERIFICADO'}]).mockResolvedValueOnce([]);
  const spaces = { manager:{query} } as any;
  const publications = { findOne:jest.fn().mockResolvedValue(p) } as any;
  return { service:new SpacesService(spaces,publications,null,null),p,query };
}

describe('Ubicación de la ficha pública',()=>{
  it('entrega coordenadas aproximadas en el orden correcto y oculta los datos privados',async()=>{
    const {service,p}=fixture({type:'Point',coordinates:[-70.731428,-33.364632]});
    const result=await service.findPublic(p.id);
    expect(result.ubicacionAproximada).toEqual({lat:-33.36,lng:-70.73});
    expect(result.espacio).not.toHaveProperty('direccionPrivada');
    expect(result.espacio).not.toHaveProperty('ubicacion');
    expect(result.espacio).not.toHaveProperty('propietarioId');
    expect(result.habitual).toEqual([]);
    expect(p.espacio.ubicacion.coordinates).toEqual([-70.731428,-33.364632]);
  });
  it.each([null,{type:'Point',coordinates:[null,-33]},{type:'Point',coordinates:[-70,91]},{type:'Point',coordinates:['-70','-33']}])('no expone un punto inválido: %j',async point=>{
    const {service,p}=fixture(point);
    expect((await service.findPublic(p.id)).ubicacionAproximada).toBeNull();
  });
  it('mantiene el bloqueo de publicaciones no aprobadas',async()=>{
    const {service,p}=fixture({type:'Point',coordinates:[-70,-33]});
    p.estado=PublicationStatus.PENDIENTE_REVISION;
    await expect(service.findPublic(p.id)).rejects.toThrow('Publicación no disponible');
  });
});
