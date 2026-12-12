// Adaptador de publicaciones aprobadas del modelo relacional de NestJS.
(() => {
  function normalize(p) {
    if (!p?.id || p.estado !== 'APROBADA' || !p.espacio) throw new Error('Publicación no disponible');
    const e = p.espacio;
    const position = p.ubicacionAproximada;
    const location = position && Number.isFinite(position.lat) && Number.isFinite(position.lng) &&
      Math.abs(position.lat) <= 90 && Math.abs(position.lng) <= 180
      ? {lat:position.lat,lng:position.lng} : null;
    const pictures = [...(p.fotografias || [])].sort((a,b)=>a.orden-b.orden);
    return {
      id:p.id, title:p.titulo, description:p.descripcion, commune:e.comuna, region:e.region,
      category:e.tipo?.nombre || '', group:e.tipo?.categoria?.nombre || '', typeId:e.tipo?.id,
      surfaceM2:e.superficieM2, price:Number(p.precioUnitario), pricingMode:p.modalidad,
      images:pictures.map((f,i)=>({imageUrl:f.archivoUrl,isCover:i===0})),
      amenities:(e.espacioAmenidades||[]).map(a=>a.amenidad?.nombre).filter(Boolean),
      conditions:p.condiciones, location
    };
  }
  function safeImage(url) {
    return typeof url === 'string' && /^(https?:\/\/|data:image\/(?:jpeg|png|webp);base64,)/i.test(url);
  }
  window.SpaceCatalog = {normalize,safeImage};
})();
