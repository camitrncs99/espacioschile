import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';

export type Address = {addressStreet:string;commune:string;region?:string};
type Point = {lat:number;lng:number};
type Result = Point & {label:string};
const normalize = (s:string) => s.trim().replace(/\s+/g,' ');
const comparable = (s:string) => normalize(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function addressParts(a:Address): string[] {
  if (!a || typeof a.addressStreet!=='string'||typeof a.commune!=='string'||typeof a.region!=='string') throw new BadRequestException('Completa dirección, comuna y región');
  const parts=[a.addressStreet,a.commune,a.region].map(normalize);
  if(parts[0].length<5||parts[0].length>250||!parts[1]||parts[1].length>80||!parts[2]||parts[2].length>80||!/[0-9]/.test(parts[0]))throw new BadRequestException('Indica calle y número, comuna y región válidos');
  return parts;
}
const regionKey = (s:string) => comparable(s).replace(/^region (de la |de |del )?/,'').replace(/ de santiago$/,'').replace(/^santiago metropolitan region$/,'metropolitana');
// Accept a pasted full address without repeating the locality in the provider query.
function streetOnly(parts:string[]):string {
  const segments=parts[0].split(',').map(normalize);
  const suffix=segments.slice(1);
  if(suffix.length && suffix.every(s=>comparable(s)==='chile'||comparable(s)===comparable(parts[1])||regionKey(s)===regionKey(parts[2])))return segments[0];
  return parts[0];
}
function signingKey(): string {
  const key=process.env.JWT_SECRET;
  if(!key)throw new ServiceUnavailableException('Configuración de geocodificación incompleta');
  return key;
}
function validPoint(p:any):p is Point {
  return p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat)<=90 && Math.abs(p.lng)<=180;
}
function signature(payload:string):Buffer {
  return createHmac('sha256',signingKey()).update('espacioschile:geo:v1:'+payload).digest();
}
export function issueLocationToken(owner:string,address:Address,point:Point):string {
  if(!validPoint(point))throw new BadRequestException('Ubicación inválida');
  const payload=Buffer.from(JSON.stringify({owner,address:addressParts(address),lat:point.lat,lng:point.lng,expires:Date.now()+86400000})).toString('base64url');
  return payload+'.'+signature(payload).toString('base64url');
}
export function verifyLocationToken(token:unknown,owner:string,address:Address):Point {
  const message='Busca y confirma nuevamente la ubicación de esta dirección antes de guardar.';
  if(typeof token!=='string'||token.length>3000)throw new BadRequestException(message);
  const [payload,mac,...rest]=token.split('.');
  if(!payload||!mac||rest.length)throw new BadRequestException(message);
  const expected=signature(payload), actual=Buffer.from(mac,'base64url');
  if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw new BadRequestException(message);
  try{
    const data=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));
    if(data.owner!==owner||JSON.stringify(data.address)!==JSON.stringify(addressParts(address))||!Number.isFinite(data.expires)||data.expires<=Date.now()||!validPoint(data))throw new Error();
    return {lat:data.lat,lng:data.lng};
  }catch{throw new BadRequestException(message);}
}
const recent = new Map<string, number>();
const cache = new Map<string, {until:number;result:Result|null}>();
export async function lookupAddress(address:Address,owner:string):Promise<Result>{
  const parts=addressParts(address);
  const key=process.env.GEOAPIFY_API_KEY?.trim();
  if(!key)throw new ServiceUnavailableException('Geocodificación no configurada. Revisa GEOAPIFY_API_KEY.');
  const cacheKey=owner+':'+JSON.stringify(parts.map(comparable));
  const cached=cache.get(cacheKey);
  if(cached&&cached.until>Date.now()){
    if(!cached.result)throw new BadRequestException('No se encontró una dirección precisa. Revisa calle, número y comuna.');
    return cached.result;
  }
  const now=Date.now();
  for(const [id,t] of recent)if(now-t>60000)recent.delete(id);
  if((recent.get(owner)||0)+2000>now||recent.size>=1000)throw new BadRequestException('Espera unos segundos antes de buscar otra dirección.');
  recent.set(owner,now);
  const inputStreet=streetOnly(parts);
  const providerRegion=regionKey(parts[2])==='metropolitana'?'Región Metropolitana de Santiago':parts[2];
  const queries:Record<string,string>[]=[{text:[inputStreet,parts[1],parts[2],'Chile'].join(', ')}];
  // An address with separate components can be resolved differently by the provider.
  const split=inputStreet.match(/^(.+?)\s+(\d+[a-z]?)$/i);
  if(split)queries.push({street:split[1],housenumber:split[2],city:parts[1],state:providerRegion,country:'Chile'});
  // Keep the previously successful input format available for pasted full addresses.
  if(inputStreet!==parts[0])queries.push({text:parts.join(', ')+', Chile'});
  else if(providerRegion!==parts[2])queries.push({text:[inputStreet,parts[1],providerRegion,'Chile'].join(', ')});
  const desired=comparable(parts[1]), region=regionKey(parts[2]);
  const houseNumbers=split?[split[2]]:inputStreet.match(/\d+[a-z]?/gi)||[];
  const matching=(data:any)=>(Array.isArray(data?.results)?data.results:[]).filter((r:any)=>{
    if(!validPoint({lat:r?.lat,lng:r?.lon})||r.country_code!=='cl'||typeof r.formatted!=='string'||typeof r.street!=='string'||!r.housenumber)return false;
    const num=String(r.housenumber).trim().toLowerCase();
    if(!houseNumbers.some(n=>n.toLowerCase()===num))return false;
    const localities=[r.city,r.county,r.municipality,r.district,r.suburb,r.city_district,r.town,r.village].filter(v=>typeof v==='string').map(v=>comparable(v).replace(/^comuna de /,''));
    const state=typeof r.state==='string'?comparable(r.state):'';
    const street=comparable(r.street).replace(/^(avenida|av\.?|calle|pasaje|pje\.?|camino)\s+/,'');
    const supplied=comparable(inputStreet).replace(/^(avenida|av\.?|calle|pasaje|pje\.?|camino)\s+/,'');
    return !!street && supplied.includes(street) && localities.includes(desired) && regionKey(state)===region
      && (r.rank?.confidence===undefined||r.rank.confidence>=0.6);
  });
  let matches:any[]=[];
  for(const query of queries){
    const url=new URL('https://api.geoapify.com/v1/geocode/search');
    url.search=new URLSearchParams({...query,filter:'countrycode:cl',format:'json',limit:'5',lang:'es',apiKey:key}).toString();
    try{
      const response=await fetch(url,{signal:AbortSignal.timeout(8000),redirect:'error'});
      if(!response.ok)throw new Error();
      matches=matching(await response.json());
    }catch{throw new ServiceUnavailableException('No fue posible consultar la dirección. Intenta nuevamente en unos minutos.');}
    // Do not retry in order to silently resolve an ambiguous first result.
    if(matches.length)break;
  }
  // No elegir silenciosamente entre direcciones homónimas alejadas.
  const first=matches[0];
  const result=first&&!matches.some(r=>Math.abs(r.lat-first.lat)>0.002||Math.abs(r.lon-first.lon)>0.002)
    ?{lat:first.lat,lng:first.lon,label:first.formatted}:null;
  if(cache.size>=500)cache.delete(cache.keys().next().value);
  cache.set(cacheKey,{until:Date.now()+3600000,result});
  if(!result)throw new BadRequestException('No se encontró una dirección precisa o hay varias coincidencias. Revisa calle, número, comuna y región.');
  return result;
}
