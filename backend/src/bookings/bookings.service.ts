import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  SolicitudArriendo,
  BookingRequestStatus,
} from './entities/booking.entity';
import { Retencion, HoldStatus } from './entities/hold.entity';
import { Reserva, ReservationStatus } from './entities/reservation.entity';
import {
  Publicacion,
  PricingModality,
  PublicationStatus,
} from '../spaces/entities/publication.entity';
import { Usuario } from '../users/entities/user.entity';
import { CreateBookingDto, UpdateBookingStatusDto } from './dto/booking.dto';

@Injectable()
export class BookingsService {
  constructor(
    @InjectRepository(SolicitudArriendo)
    private readonly requestsRepository: Repository<SolicitudArriendo>,
    @InjectRepository(Retencion)
    private readonly holdsRepository: Repository<Retencion>,
    @InjectRepository(Reserva)
    private readonly reservationsRepository: Repository<Reserva>,
    @InjectRepository(Publicacion)
    private readonly publicationsRepository: Repository<Publicacion>,
  ) {}

  async create(
    createDto: CreateBookingDto,
    client: Usuario,
  ): Promise<SolicitudArriendo> {
    const publicacion = await this.publicationsRepository.findOne({
      where: {
        id: createDto.publicacionId,
        estado: PublicationStatus.APROBADA,
      },
      relations: ['espacio'],
    });

    if (!publicacion || !publicacion.espacio) {
      throw new NotFoundException(
        'La publicación solicitada no existe o no está aprobada',
      );
    }

    if (publicacion.espacio.propietarioId === client.id) {
      throw new BadRequestException(
        'No puedes solicitar una reserva de tu propio espacio',
      );
    }

    const start = new Date(createDto.startDate);
    const end = new Date(createDto.endDate);

    if (start >= end) {
      throw new BadRequestException(
        'La fecha de fin debe ser posterior a la fecha de inicio',
      );
    }

    if (start < new Date()) {
      throw new BadRequestException(
        'No se pueden agendar reservas en fechas pasadas',
      );
    }

    const conflictingReservation = await this.reservationsRepository
      .createQueryBuilder('reserva')
      .where('reserva.espacio_id = :espacioId', {
        espacioId: publicacion.espacioId,
      })
      .andWhere('reserva.estado IN (:...activeStatuses)', {
        activeStatuses: [
          ReservationStatus.CONFIRMADA,
          ReservationStatus.FINALIZADA,
        ],
      })
      .andWhere('reserva.inicio < :end AND reserva.fin > :start', {
        start,
        end,
      })
      .getOne();

    if (conflictingReservation) {
      throw new BadRequestException(
        'El espacio ya se encuentra reservado en el rango de fechas seleccionado',
      );
    }

    const conflictingHold = await this.holdsRepository
      .createQueryBuilder('retencion')
      .where('retencion.espacio_id = :espacioId', {
        espacioId: publicacion.espacioId,
      })
      .andWhere('retencion.estado = :estado', { estado: HoldStatus.VIGENTE })
      .andWhere('retencion.inicio < :end AND retencion.fin > :start', {
        start,
        end,
      })
      .getOne();

    if (conflictingHold) {
      throw new BadRequestException(
        'El espacio tiene una retención temporal vigente en el rango seleccionado',
      );
    }

    const diffHours = (end.getTime() - start.getTime()) / (1000 * 60 * 60);
    let cantidadUnidades = createDto.cantidadUnidades || 1;
    if (!createDto.cantidadUnidades) {
      if (publicacion.modalidad === PricingModality.HORA) {
        cantidadUnidades = Math.max(1, Math.ceil(diffHours));
      } else if (publicacion.modalidad === PricingModality.DIA) {
        cantidadUnidades = Math.max(1, Math.ceil(diffHours / 24));
      } else if (publicacion.modalidad === PricingModality.SEMANA) {
        cantidadUnidades = Math.max(1, Math.ceil(diffHours / (24 * 7)));
      } else {
        cantidadUnidades = Math.max(1, Math.ceil(diffHours / (24 * 30)));
      }
    }

    const importeTotal =
      cantidadUnidades * Number(publicacion.precioUnitario);

    const request = this.requestsRepository.create({
      publicacionId: publicacion.id,
      clienteId: client.id,
      inicio: start,
      fin: end,
      proposito: createDto.purpose,
      cantidadUnidades,
      importeTotal,
      estado: BookingRequestStatus.PENDIENTE_APROBACION,
    });

    return await this.requestsRepository.save(request);
  }

  async findMyBookings(client: Usuario): Promise<SolicitudArriendo[]> {
    return await this.requestsRepository.find({
      where: { clienteId: client.id },
      relations: ['publicacion', 'publicacion.espacio', 'reserva'],
      order: { fechaSolicitud: 'DESC' },
    });
  }

  async findOwnerRequests(owner: Usuario): Promise<SolicitudArriendo[]> {
    return await this.requestsRepository
      .createQueryBuilder('solicitud')
      .innerJoinAndSelect('solicitud.publicacion', 'publicacion')
      .innerJoinAndSelect('publicacion.espacio', 'espacio')
      .innerJoinAndSelect('solicitud.cliente', 'cliente')
      .where('espacio.propietario_id = :ownerId', { ownerId: owner.id })
      .orderBy('solicitud.fecha_solicitud', 'DESC')
      .getMany();
  }

  async updateStatus(
    id: string,
    updateDto: UpdateBookingStatusDto,
    owner: Usuario,
  ): Promise<SolicitudArriendo> {
    const request = await this.requestsRepository.findOne({
      where: { id },
      relations: ['publicacion', 'publicacion.espacio'],
    });

    if (!request) {
      throw new NotFoundException('Solicitud de arriendo no encontrada');
    }

    if (request.publicacion.espacio.propietarioId !== owner.id) {
      throw new ForbiddenException(
        'No tienes permiso para gestionar esta solicitud',
      );
    }

    if (request.estado !== BookingRequestStatus.PENDIENTE_APROBACION) {
      throw new BadRequestException(
        `No se puede cambiar el estado de una solicitud que ya está en ${request.estado}`,
      );
    }

    request.estado = updateDto.status;
    request.fechaDecision = new Date();
    if (updateDto.status === BookingRequestStatus.RECHAZADA) {
      request.motivoRechazo =
        updateDto.motivoRechazo || 'Rechazada por el propietario';
    }

    return await this.requestsRepository.save(request);
  }
}
