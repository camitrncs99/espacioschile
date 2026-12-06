import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Espacio } from './entities/space.entity';
import { Publicacion, PublicationStatus } from './entities/publication.entity';
import { Fotografia } from './entities/space-image.entity';
import { EspacioAmenidad } from './entities/space-amenity.entity';
import { SearchSpacesDto } from './dto/search-spaces.dto';
import { CreateSpaceDto } from './dto/create-space.dto';
import { Usuario } from '../users/entities/user.entity';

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
  ): Promise<Publicacion> {
    const newSpace = this.spacesRepository.create({
      propietarioId: owner.id,
      tipoId: createSpaceDto.tipoId,
      region: createSpaceDto.region || 'Región Metropolitana',
      comuna: createSpaceDto.commune,
      direccionPrivada: createSpaceDto.addressStreet,
      ubicacion: {
        type: 'Point',
        coordinates: [createSpaceDto.lng, createSpaceDto.lat],
      },
      superficieM2: createSpaceDto.surfaceM2 ?? null,
      capacidad: createSpaceDto.capacityPeople ?? null,
    });

    const savedSpace = await this.spacesRepository.save(newSpace);

    if (createSpaceDto.amenityIds && createSpaceDto.amenityIds.length > 0) {
      const amenityEntities = createSpaceDto.amenityIds.map((amenidadId) =>
        this.spaceAmenitiesRepository.create({
          espacioId: savedSpace.id,
          amenidadId,
        }),
      );
      await this.spaceAmenitiesRepository.save(amenityEntities);
    }

    const newPublication = this.publicationsRepository.create({
      espacioId: savedSpace.id,
      titulo: createSpaceDto.title,
      descripcion: createSpaceDto.description,
      modalidad: createSpaceDto.pricingMode,
      precioUnitario: createSpaceDto.unitPrice,
      condiciones: createSpaceDto.condiciones ?? null,
      estado: PublicationStatus.PENDIENTE_REVISION,
    });

    const savedPublication =
      await this.publicationsRepository.save(newPublication);

    if (createSpaceDto.images && createSpaceDto.images.length > 0) {
      const imageEntities = createSpaceDto.images
        .slice(0, 5)
        .map((url, index) =>
          this.imagesRepository.create({
            publicacionId: savedPublication.id,
            archivoUrl: url,
            orden: index + 1,
          }),
        );
      await this.imagesRepository.save(imageEntities);
    }

    return await this.findOne(savedPublication.id);
  }

  async search(filters: SearchSpacesDto): Promise<Publicacion[]> {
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

    return await query.getMany();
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
