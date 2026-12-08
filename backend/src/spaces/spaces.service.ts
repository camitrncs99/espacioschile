import { Injectable, NotFoundException, ForbiddenException, BadRequestException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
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
      });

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
    if (publication.estado !== PublicationStatus.APROBADA) {
      throw new NotFoundException('Publicación no disponible');
    }
    return this.publicView(publication);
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
    const result = await this.publicationsRepository.update(
      { id, estado: PublicationStatus.PENDIENTE_REVISION },
      { estado: body.estado as PublicationStatus, motivoRevision: body.estado === PublicationStatus.RECHAZADA ? reason : null, revisorId: user.id, fechaRevision: new Date() },
    );
    if (!result.affected) throw new ConflictException('Publicación inexistente o ya resuelta');
    return { id, estado: body.estado };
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
