import { getWeeklyRules, isHabituallyAvailable, normalizeWeeklyRules } from './habitual-availability';
import { refreshSpaceLifecycle } from '../bookings/booking-lifecycle';
import { expireBookingKyc } from '../kyc/booking-kyc';
import { Injectable, NotFoundException, ForbiddenException, BadRequestException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Espacio } from './entities/space.entity';
import { Publicacion, PublicationStatus } from './entities/publication.entity';
import { Fotografia } from './entities/space-image.entity';
import { EspacioAmenidad } from './entities/space-amenity.entity';
import { TipoEspacio } from './entities/space-type.entity';
import { Amenidad } from './entities/amenity.entity';
import { SearchSpacesDto } from './dto/search-spaces.dto';
import { CreateSpaceDto } from './dto/create-space.dto';
import { Usuario, KycStatus } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

@Injectable()
export class SpacesService {
  constructor(
    @InjectRepository(Espacio)
    private readonly spacesRepository: Repository<Espacio>,
    @InjectRepository(Publicacion)
    private readonly publicationsRepository: Repository<Publicacion>,
    @InjectRepository(Fotografia)
    private readonly imagesRepository: Repository<Fotografia>,
    @InjectRepository(EspacioAmenidad)
    private readonly spaceAmenitiesRepository: Repository<EspacioAmenidad>,
  ) {}

  async create(
    createSpaceDto: CreateSpaceDto,
    owner: Usuario,
  ): Promise<{ id: string; estado: PublicationStatus }> {
    this.requireRole(owner, RoleName.PROPIETARIO);
    if (owner.estadoVerificacion !== KycStatus.VERIFICADO) {
      throw new ForbiddenException('Debes verificar tu identidad antes de publicar');
    }
    if (!createSpaceDto.images?.length || createSpaceDto.images.length > 5) {
      throw new BadRequestException('Debes incluir entre 1 y 5 fotografías');
    }
    if (createSpaceDto.images.some(image => image.length > 2000000 || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(image))) {
      throw new BadRequestException('Las fotografías deben ser JPEG válidos y comprimidos');
    }
    const id = await this.spacesRepository.manager.transaction(async (manager) => {
      const [account]=await manager.query("SELECT estado_cuenta,estado_verificacion FROM usuarios WHERE id_usuario=$1 FOR UPDATE",[owner.id]);
      if(account?.estado_cuenta!=='ACTIVA'||account?.estado_verificacion!=='VERIFICADO')throw new ForbiddenException('Cuenta no habilitada para publicar');
      const spaces = manager.getRepository(Espacio);
      const publications = manager.getRepository(Publicacion);
      const photos = manager.getRepository(Fotografia);
      const links = manager.getRepository(EspacioAmenidad);
      const type = await manager.getRepository(TipoEspacio).findOneBy({ id: createSpaceDto.tipoId });
      if (!type) throw new BadRequestException('Tipo de espacio inexistente');
      const amenityIds = [...new Set(createSpaceDto.amenityIds || [])];
      for (const amenidadId of amenityIds) {
        if (!(await manager.getRepository(Amenidad).findOneBy({ id: amenidadId }))) {
          throw new BadRequestException('Amenidad inexistente');
        }
      }
      const space = await spaces.save(spaces.create({
        propietarioId: owner.id,
        tipoId: createSpaceDto.tipoId,
        region: createSpaceDto.region || 'Región Metropolitana',
        comuna: createSpaceDto.commune,
        direccionPrivada: createSpaceDto.addressStreet,
        ubicacion: { type: 'Point', coordinates: [createSpaceDto.lng, createSpaceDto.lat] },
        superficieM2: createSpaceDto.surfaceM2 ?? null,
        capacidad: createSpaceDto.capacityPeople ?? null,
      }));
      if (amenityIds.length) await links.save(amenityIds.map(amenidadId => links.create({ espacioId: space.id, amenidadId })));
      const publication = await publications.save(publications.create({
        espacioId: space.id,
        titulo: createSpaceDto.title,
        descripcion: createSpaceDto.description,
        modalidad: createSpaceDto.pricingMode,
        precioUnitario: createSpaceDto.unitPrice,
        condiciones: createSpaceDto.condiciones ?? null,
        estado: PublicationStatus.PENDIENTE_REVISION,
      }));
      await photos.save(createSpaceDto.images.map((url, index) => photos.create({
        publicacionId: publication.id, archivoUrl: url, orden: index + 1,
      })));
      await manager.query("INSERT INTO auditoria_acciones(actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'publicaciones',$2,'CREAR_PUBLICACION',$3::jsonb)",[owner.id,publication.id,JSON.stringify({estado:publication.estado})]);
      return publication.id;
    });
    return { id, estado: PublicationStatus.PENDIENTE_REVISION };
  }

  async catalog() {
    const types = await this.spacesRepository.manager.getRepository(TipoEspacio).find({ order: { nombre: 'ASC' } });
    const amenities = await this.spacesRepository.manager.getRepository(Amenidad).find({ order: { nombre: 'ASC' } });
    return { types: types.map(({ id, nombre }) => ({ id, nombre })), amenities: amenities.map(({ id, nombre }) => ({ id, nombre })) };
  }

  async search(filters: SearchSpacesDto) {
    const query = this.publicationsRepository
      .createQueryBuilder('publicacion')
      .innerJoinAndSelect('publicacion.espacio', 'espacio')
      .innerJoinAndSelect('espacio.tipo', 'tipo')
      .innerJoinAndSelect('tipo.categoria', 'categoria')
      .leftJoinAndSelect('publicacion.fotografias', 'fotografia')
      .leftJoinAndSelect('espacio.espacioAmenidades', 'espacioAmenidad')
      .leftJoinAndSelect('espacioAmenidad.amenidad', 'amenidad')
      .where('publicacion.estado = :estado', {
        estado: PublicationStatus.APROBADA,
      })
      .andWhere("EXISTS (SELECT 1 FROM usuarios u WHERE u.id_usuario=espacio.propietario_id AND u.estado_cuenta='ACTIVA' AND u.estado_verificacion='VERIFICADO')");

    if (filters.commune) {
      query.andWhere('LOWER(espacio.comuna) = LOWER(:commune)', {
        commune: filters.commune,
      });
    }

    if (filters.category) {
      query.andWhere('LOWER(categoria.nombre) LIKE LOWER(:category)', {
        category: `%${filters.category}%`,
      });
    }

    if (filters.subCategory) {
      query.andWhere('LOWER(tipo.nombre) LIKE LOWER(:subCategory)', {
        subCategory: `%${filters.subCategory}%`,
      });
    }

    if (filters.pricingMode) {
      query.andWhere('publicacion.modalidad = :pricingMode', {
        pricingMode: filters.pricingMode,
      });
    }

    if (filters.maxPrice !== undefined) {
      query.andWhere('publicacion.precio_unitario <= :maxPrice', {
        maxPrice: filters.maxPrice,
      });
    }

    if (filters.lat !== undefined && filters.lng !== undefined) {
      const radius = filters.radiusMeters || 5000;
      query.andWhere(
        `ST_DWithin(
          espacio.ubicacion,
          ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography,
          :radius
        )`,
        { lng: filters.lng, lat: filters.lat, radius },
      );
    }

    return (await query.getMany()).map((p) => this.publicView(p));
  }

  private requireRole(user: Usuario, role: RoleName) {
    if (!user.usuarioRoles?.some((ur) => ur.rol?.nombre === role)) {
      throw new ForbiddenException('No tienes autorización para esta operación');
    }
  }

  private publicView(p: Publicacion) {
    const { direccionPrivada, ubicacion, propietarioId, ...space } = p.espacio;
    return { ...p, espacio: space };
  }

  async findPublic(id: string) {
    const publication = await this.findOne(id);
    const [owner]=await this.spacesRepository.manager.query('SELECT estado_cuenta,estado_verificacion FROM usuarios WHERE id_usuario=$1',[publication.espacio.propietarioId]);
    if (publication.estado !== PublicationStatus.APROBADA || owner?.estado_cuenta !== 'ACTIVA' || owner?.estado_verificacion !== 'VERIFICADO') {
      throw new NotFoundException('Publicación no disponible');
    }
    return { ...this.publicView(publication), habitual: await getWeeklyRules(this.spacesRepository.manager, publication.espacioId) };
  }

  private panelView(p: Publicacion) {
    const e = p.espacio;
    let reglas: Record<string, string> = {};
    try {
      const parsed = JSON.parse(p.condiciones || '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) reglas = parsed;
    } catch { /* Las condiciones de la semilla pueden ser texto libre. */ }

    return {
      id: p.id,
      titulo: p.titulo,
      descripcion: p.descripcion,
      estado: p.estado,
      categoria: e.tipo?.nombre,
      comuna: e.comuna,
      region: e.region,
      direccion: e.direccionPrivada,
      superficie: e.superficieM2,
      emailPropietario: e.propietario?.email,
      modalidad: p.modalidad.toLowerCase(),
      precio: Number(p.precioUnitario),
      fechaEnvio: p.fechaPublicacion,
      fechaRevision: p.fechaRevision,
      motivoRechazo: p.motivoRevision,
      condiciones: p.condiciones,
      reglas,
      amenities: (e.espacioAmenidades || []).map((a) => a.amenidad?.nombre).filter(Boolean),
      photos: [...(p.fotografias || [])].sort((a, b) => a.orden - b.orden).map((f) => f.archivoUrl),
    };
  }

  private panelRelations = [
    'espacio', 'espacio.tipo', 'espacio.propietario',
    'espacio.espacioAmenidades', 'espacio.espacioAmenidades.amenidad', 'fotografias',
  ];

  private async ownedSpace(manager: EntityManager, id: string, user: Usuario, lock = false): Promise<string> {
    this.requireRole(user, RoleName.PROPIETARIO);
    const rows = await manager.query(
      'SELECT e.id_espacio FROM espacios e JOIN publicaciones p ON p.espacio_id=e.id_espacio WHERE p.id_publicacion=$1 AND e.propietario_id=$2' + (lock ? ' FOR UPDATE OF e' : ''),
      [id, user.id],
    );
    if (!rows.length) throw new NotFoundException('No se encontró una publicación propia');
    return rows[0].id_espacio;
  }

  async availability(id: string, user: Usuario) {
    const manager = this.spacesRepository.manager;
    const space = await this.ownedSpace(manager, id, user);
    await expireBookingKyc(manager, { ownerId: user.id });
    await manager.transaction(async tx=>{
      await tx.query('SELECT id_espacio FROM espacios WHERE id_espacio=$1 FOR UPDATE',[space]);
      await refreshSpaceLifecycle(tx,space);
    });
    const events = await manager.query(
      `SELECT id_bloqueo AS id,inicio,fin,motivo,'BLOQUEO' AS tipo FROM bloqueos_excepcionales WHERE espacio_id=$1
       UNION ALL SELECT id_reserva,inicio,fin,NULL,'RESERVA' FROM reservas WHERE espacio_id=$1 AND estado IN ('CONFIRMADA','FINALIZADA')
       UNION ALL SELECT id_retencion,inicio,fin,NULL,'RETENCION' FROM retenciones WHERE espacio_id=$1 AND estado='VIGENTE' AND vence_en>NOW()
       UNION ALL SELECT s.id_solicitud,s.inicio,s.fin,NULL,'SOLICITUD' FROM solicitudes_arriendo s JOIN publicaciones p ON p.id_publicacion=s.publicacion_id WHERE p.espacio_id=$1 AND s.estado IN ('PENDIENTE_APROBACION','EN_VERIFICACION_KYC')
       ORDER BY inicio`, [space],
    );
    return { events, habitual: await getWeeklyRules(manager, space) };
  }

  async updateHabitual(id: string, body: { rules: unknown }, user: Usuario) {
    return this.spacesRepository.manager.transaction(async manager => {
      const space = await this.ownedSpace(manager, id, user, true);
      const [publication] = await manager.query('SELECT modalidad FROM publicaciones WHERE id_publicacion=$1',[id]);
      const rules = normalizeWeeklyRules(body?.rules, publication.modalidad === 'HORA');
      // La modificación y la comprobación se realizan bajo el mismo bloqueo
      // que las aprobaciones, los bloqueos manuales y los pagos.
      await manager.query('DELETE FROM disponibilidad_habitual WHERE espacio_id=$1',[space]);
      for (const rule of rules) {
        await manager.query(
          'INSERT INTO disponibilidad_habitual (espacio_id,dia_semana,hora_inicio,hora_fin) VALUES ($1,$2,$3,$4)',
          [space,rule.day,rule.start,rule.end],
        );
      }
      const commitments = await manager.query(
        `SELECT inicio,fin FROM reservas WHERE espacio_id=$1 AND estado='CONFIRMADA' AND fin>NOW()
         UNION ALL SELECT inicio,fin FROM retenciones WHERE espacio_id=$1 AND estado='VIGENTE' AND vence_en>NOW()`,
        [space],
      );
      for (const event of commitments) {
        if (!(await isHabituallyAvailable(manager,space,event.inicio,event.fin))) {
          throw new ConflictException('El nuevo horario excluye una reserva confirmada o retención vigente. Se conservó la programación anterior.');
        }
      }
      return { habitual: await getWeeklyRules(manager,space) };
    });
  }

  async createBlock(id: string, body: { startDate: string; endDate: string; reason?: string }, user: Usuario) {
    const start = new Date(body?.startDate);
    const end = new Date(body?.endDate);
    if (typeof body?.startDate !== 'string' || typeof body?.endDate !== 'string' ||
        !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start < new Date() || end <= start) {
      throw new BadRequestException('Ingresa un período futuro válido');
    }
    if (body.reason !== undefined && (typeof body.reason !== 'string' || body.reason.length > 250)) {
      throw new BadRequestException('El motivo admite hasta 250 caracteres');
    }
    return this.spacesRepository.manager.transaction(async manager => {
      const space = await this.ownedSpace(manager, id, user, true);
      const conflict = await manager.query(
        `SELECT 1 FROM reservas WHERE espacio_id=$1 AND estado IN ('CONFIRMADA','FINALIZADA') AND inicio<$3 AND fin>$2
         UNION ALL SELECT 1 FROM retenciones WHERE espacio_id=$1 AND estado='VIGENTE' AND vence_en>NOW() AND inicio<$3 AND fin>$2
         UNION ALL SELECT 1 FROM bloqueos_excepcionales WHERE espacio_id=$1 AND inicio<$3 AND fin>$2 LIMIT 1`,
        [space, start, end],
      );
      if (conflict.length) throw new ConflictException('El período coincide con una reserva, retención o bloqueo existente');
      const rows = await manager.query(
        'INSERT INTO bloqueos_excepcionales (espacio_id,inicio,fin,motivo) VALUES ($1,$2,$3,$4) RETURNING id_bloqueo AS id,inicio,fin,motivo',
        [space, start, end, body.reason?.trim() || null],
      );
      return rows[0];
    });
  }

  async removeBlock(id: string, blockId: string, user: Usuario) {
    return this.spacesRepository.manager.transaction(async manager => {
      const space = await this.ownedSpace(manager, id, user, true);
      const rows = await manager.query('SELECT id_bloqueo FROM bloqueos_excepcionales WHERE espacio_id=$1 AND id_bloqueo=$2', [space, blockId]);
      if (!rows.length) throw new NotFoundException('Bloqueo no encontrado');
      await manager.query('DELETE FROM bloqueos_excepcionales WHERE espacio_id=$1 AND id_bloqueo=$2', [space, blockId]);
      return { eliminado: true };
    });
  }

  async listMine(user: Usuario) {
    this.requireRole(user, RoleName.PROPIETARIO);
    const publications = await this.publicationsRepository.find({
      where: { espacio: { propietarioId: user.id } },
      relations: this.panelRelations,
      order: { fechaPublicacion: 'DESC' },
    });
    return publications.map((p) => this.panelView(p));
  }

  async listForModeration(user: Usuario) {
    this.requireRole(user, RoleName.ADMINISTRADOR);
    const publications = await this.publicationsRepository.find({
      relations: this.panelRelations,
      order: { fechaPublicacion: 'DESC' },
    });
    return publications.map((p) => this.panelView(p));
  }

  async moderate(id: string, body: { estado: string; motivo?: string }, user: Usuario) {
    this.requireRole(user, RoleName.ADMINISTRADOR);
    if (body?.estado !== PublicationStatus.APROBADA && body?.estado !== PublicationStatus.RECHAZADA) {
      throw new BadRequestException('Decisión de moderación inválida');
    }
    const reason = typeof body.motivo === 'string' ? body.motivo.trim() : '';
    if (body.estado === PublicationStatus.RECHAZADA && reason.length < 10) {
      throw new BadRequestException('Indica un motivo de rechazo de al menos 10 caracteres');
    }
    return this.publicationsRepository.manager.transaction(async manager=>{
      const result=await manager.getRepository(Publicacion).update(
        {id,estado:PublicationStatus.PENDIENTE_REVISION},
        {estado:body.estado as PublicationStatus,motivoRevision:body.estado===PublicationStatus.RECHAZADA?reason:null,revisorId:user.id,fechaRevision:new Date()},
      );
      if(!result.affected)throw new ConflictException('Publicación inexistente o ya resuelta');
      await manager.query(`INSERT INTO auditoria_acciones(actor_id,entidad,identificador_objeto,accion,detalle)
        VALUES ($1,'publicaciones',$2,$3,$4::jsonb)`,[user.id,id,body.estado===PublicationStatus.APROBADA?'APROBAR_PUBLICACION':'RECHAZAR_PUBLICACION',
        JSON.stringify({estado:body.estado,motivo:body.estado===PublicationStatus.RECHAZADA?reason:null})]);
      return {id,estado:body.estado};
    });
  }

  async findOne(id: string): Promise<Publicacion> {
    const publication = await this.publicationsRepository.findOne({
      where: { id },
      relations: [
        'espacio',
        'espacio.tipo',
        'espacio.tipo.categoria',
        'espacio.espacioAmenidades',
        'espacio.espacioAmenidades.amenidad',
        'fotografias',
      ],
    });
    if (!publication) {
      throw new NotFoundException(`Publicación con ID ${id} no encontrada`);
    }
    return publication;
  }
}
