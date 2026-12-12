import { issueLocationToken, lookupAddress, verifyLocationToken } from './geocoding';
import { SpacesService } from './spaces.service';
import { KycStatus, Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';
const address={addressStreet:'Av. Ejemplo 123',commune:'Maipú',region:'Región Metropolitana'};
const location={lat:-33.51,lng:-70.76};
const response={results:[{lat:location.lat,lon:location.lng,country_code:'cl',formatted:'Avenida Ejemplo 123, Maipú, Chile',street:'Avenida Ejemplo',housenumber:'123',city:'Maipú',state:'Región Metropolitana de Santiago',rank:{confidence:0.95}}]};
const oldSecret=process.env.JWT_SECRET, oldKey=process.env.GEOAPIFY_API_KEY;
beforeAll(()=>{process.env.JWT_SECRET='synthetic-test-secret';process.env.GEOAPIFY_API_KEY='synthetic-test-key';});
afterAll(()=>{if(oldSecret===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=oldSecret;if(oldKey===undefined)delete process.env.GEOAPIFY_API_KEY;else process.env.GEOAPIFY_API_KEY=oldKey;});
afterEach(()=>jest.restoreAllMocks());
describe('Geocodificación segura',()=>{
  it('firma y verifica un punto para la cuenta y dirección',()=>{
    const token=issueLocationToken('owner',address,location);
    expect(verifyLocationToken(token,'owner',address)).toEqual(location);
    expect(()=>verifyLocationToken(token,'another',address)).toThrow();
    expect(()=>verifyLocationToken(token,'owner',{...address,addressStreet:'Av. Ejemplo 345'})).toThrow();
    expect(()=>verifyLocationToken(token+'X','owner',address)).toThrow();
  });
  it('rechaza un token caducado y un punto no válido',()=>{
    const now=jest.spyOn(Date,'now').mockReturnValue(10000);
    const token=issueLocationToken('owner',address,location);
    now.mockReturnValue(10000+86400001);
    expect(()=>verifyLocationToken(token,'owner',address)).toThrow();
    expect(()=>issueLocationToken('owner',address,{lat:100,lng:0})).toThrow();
  });
  it('consulta el proveedor en Chile y conserva su resultado en caché',async()=>{
    const fetcher=jest.spyOn(global,'fetch').mockResolvedValue({ok:true,json:async()=>response} as Response);
    const result=await lookupAddress(address,'cache-owner');
    expect(result).toEqual({...location,label:response.results[0].formatted});
    expect(await lookupAddress(address,'cache-owner')).toEqual(result);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const url=fetcher.mock.calls[0][0] as URL;
    expect(url.searchParams.get('filter')).toBe('countrycode:cl');
  });
  it('reintenta con campos estructurados si la búsqueda de texto no devuelve una dirección precisa',async()=>{
    const fetcher=jest.spyOn(global,'fetch')
      .mockResolvedValueOnce({ok:true,json:async()=>({results:[]})} as Response)
      .mockResolvedValueOnce({ok:true,json:async()=>response} as Response);
    expect(await lookupAddress(address,'structured-owner')).toEqual({...location,label:response.results[0].formatted});
    const first=(fetcher.mock.calls[0][0] as URL).searchParams;
    const second=(fetcher.mock.calls[1][0] as URL).searchParams;
    expect(first.get('text')).toBe('Av. Ejemplo 123, Maipú, Región Metropolitana, Chile');
    expect(second.has('text')).toBe(false);
    expect(second.get('street')).toBe('Av. Ejemplo');
    expect(second.get('housenumber')).toBe('123');
    expect(second.get('city')).toBe('Maipú');
    expect(second.get('state')).toBe('Región Metropolitana de Santiago');
    expect(second.get('country')).toBe('Chile');
    expect(second.get('filter')).toBe('countrycode:cl');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('también admite una dirección completa pegada sin repetir comuna y región',async()=>{
    const fetcher=jest.spyOn(global,'fetch').mockResolvedValue({ok:true,json:async()=>response} as Response);
    await lookupAddress({...address,addressStreet:'Av. Ejemplo 123, Maipú, Región Metropolitana, Chile'},'full-address-owner');
    expect((fetcher.mock.calls[0][0] as URL).searchParams.get('text')).toBe('Av. Ejemplo 123, Maipú, Región Metropolitana, Chile');
  });
  it('no confunde el número incluido en el nombre de una calle con la numeración del inmueble',async()=>{
    jest.spyOn(global,'fetch').mockResolvedValue({ok:true,json:async()=>({results:[{...response.results[0],street:'5 de Abril',housenumber:'5'}]})} as Response);
    await expect(lookupAddress({...address,addressStreet:'5 de Abril 123'},'numbered-street-owner')).rejects.toThrow('No se encontró');
  });
  it('rechaza otra región incluso en los reintentos',async()=>{
    jest.spyOn(global,'fetch').mockResolvedValue({ok:true,json:async()=>({results:[{...response.results[0],state:'Región de Valparaíso'}]})} as Response);
    await expect(lookupAddress(address,'wrong-region-owner')).rejects.toThrow('No se encontró');
  });
  it('rechaza una coincidencia sin número o en una comuna incorrecta',async()=>{
    jest.spyOn(global,'fetch').mockResolvedValue({ok:true,json:async()=>({results:[{...response.results[0],housenumber:null},{...response.results[0],city:'Otra comuna'}]})} as Response);
    await expect(lookupAddress(address,'no-match-owner')).rejects.toThrow('No se encontró');
  });
  it('no inventa una ubicación si el proveedor falla',async()=>{
    jest.spyOn(global,'fetch').mockRejectedValue(new Error('network failure'));
    await expect(lookupAddress(address,'offline-owner')).rejects.toThrow('No fue posible');
  });
  it('exige propietario verificado y consentimiento antes de consultar',async()=>{
    const user={id:'owner',estadoVerificacion:KycStatus.VERIFICADO,usuarioRoles:[{rol:{nombre:RoleName.PROPIETARIO}}]} as Usuario;
    const svc=new SpacesService(null,null,null,null);
    const fetcher=jest.spyOn(global,'fetch');
    await expect(svc.previewLocation({...address,consent:false},user)).rejects.toThrow('Autoriza');
    await expect(svc.previewLocation({...address,consent:true},{...user,estadoVerificacion:KycStatus.NO_VERIFICADO})).rejects.toThrow('identidad');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('rechaza resultados ambiguos',async()=>{
    const fetcher=jest.spyOn(global,'fetch').mockResolvedValue({ok:true,json:async()=>({results:[response.results[0],{...response.results[0],lat:-33.52}]})} as Response);
    await expect(lookupAddress(address,'ambiguous-owner')).rejects.toThrow('varias coincidencias');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
