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
import { RoleName } from '../users/entities/role.entity';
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
    this.requireRole(client, RoleName.CLIENTE);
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

    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end) {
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
      .andWhere('retencion.estado = :estado AND retencion.vence_en > NOW()', { estado: HoldStatus.VIGENTE })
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

    const purpose = createDto.purpose.trim();
    if (purpose.length < 5) throw new BadRequestException('Describe el propósito del arriendo');
    const blocked = await this.requestsRepository.manager.query(
      'SELECT 1 FROM bloqueos_excepcionales WHERE espacio_id=$1 AND inicio<$3 AND fin>$2 LIMIT 1',
      [publicacion.espacioId,start,end],
    );
    if (blocked.length) throw new BadRequestException('El espacio tiene un bloqueo de disponibilidad en ese período');
    const duplicate = await this.requestsRepository.findOneBy({
      publicacionId:publicacion.id, clienteId:client.id, inicio:start, fin:end,
      estado:BookingRequestStatus.PENDIENTE_APROBACION,
    });
    if (duplicate) throw new BadRequestException('Ya enviaste una solicitud para este período');
    const diffHours = (end.getTime() - start.getTime()) / 3600000;
    if (publicacion.modalidad === PricingModality.HORA && !Number.isInteger(diffHours)) {
      throw new BadRequestException('Para arriendos por hora, selecciona un intervalo de horas completas');
    }
    const divisor = { HORA:1, DIA:24, SEMANA:168, MES:720 }[publicacion.modalidad];
    const cantidadUnidades = Math.max(1, Math.ceil(diffHours / divisor));
    const importeTotal =
      cantidadUnidades * Number(publicacion.precioUnitario);

    const request = this.requestsRepository.create({
      publicacionId: publicacion.id,
      clienteId: client.id,
      inicio: start,
      fin: end,
      proposito: purpose,
      cantidadUnidades,
      importeTotal,
      estado: BookingRequestStatus.PENDIENTE_APROBACION,
    });

    return await this.requestsRepository.save(request);
  }

  private requireRole(user: Usuario, role: RoleName) {
    if (!user.usuarioRoles?.some(ur => ur.rol?.nombre === role)) {
      throw new ForbiddenException('No tienes autorización para esta operación');
    }
  }

  private panel(request: SolicitudArriendo) {
    let estado: string = request.estado;
    if (request.reserva?.estado === ReservationStatus.CONFIRMADA) estado = 'CONFIRMADA_PAGADA';
    else if (request.reserva?.estado === ReservationStatus.FINALIZADA) estado = 'FINALIZADA';
    else if (request.reserva?.estado === ReservationStatus.CANCELADA) estado = 'CANCELADA';
    else if (request.pagos?.some(p=>p.estado==='REVISION_ADMIN')) estado = 'REVISION_ADMIN';
    else if (request.estado === BookingRequestStatus.APROBADA) {
      estado = request.retencion?.estado === HoldStatus.VIGENTE && new Date(request.retencion.venceEn) > new Date()
        ? 'APROBADA_POR_PROPIETARIO' : 'EXPIRADA';
    }
    return {
      id:request.id, publicacionId:request.publicacionId,
      tituloEspacio:request.publicacion?.titulo, emailCliente:request.cliente?.email,
      modalidad:request.publicacion?.modalidad, precioBase:Number(request.publicacion?.precioUnitario),
      importeTotal:Number(request.importeTotal), cantidadUnidades:request.cantidadUnidades,
      fechaInicio:request.inicio, fechaTermino:request.fin, fechaSolicitud:request.fechaSolicitud,
      estado, proposito:request.proposito, motivoRechazo:request.motivoRechazo,
      venceEn:request.retencion?.venceEn, reservaId:request.reserva?.id,
      comprobante:request.reserva?.comprobante ? {
        folio:request.reserva.comprobante.folio, leyenda:request.reserva.comprobante.leyendaPrueba,
        fecha:request.reserva.comprobante.fechaEmision,
      } : null,
      direccionAcordada:request.reserva?.direccionAcordada,
      comision:request.reserva ? Number(request.reserva.comision) : null,
      importeNeto:request.reserva ? Number(request.reserva.importeNeto) : null,
    };
  }

  async findMyBookings(client: Usuario) {
    this.requireRole(client, RoleName.CLIENTE);
    const requests = await this.requestsRepository.find({
      where:{clienteId:client.id},
      relations:['publicacion','retencion','reserva','reserva.comprobante','pagos'],
      order:{fechaSolicitud:'DESC'},
    });
    return requests.map(r=>this.panel(r));
  }

  async findOwnerRequests(owner: Usuario) {
    this.requireRole(owner, RoleName.PROPIETARIO);
    const requests = await this.requestsRepository.createQueryBuilder('solicitud')
      .innerJoinAndSelect('solicitud.publicacion','publicacion')
      .innerJoin('publicacion.espacio','espacio')
      .leftJoinAndSelect('solicitud.cliente','cliente')
      .leftJoinAndSelect('solicitud.retencion','retencion')
      .leftJoinAndSelect('solicitud.reserva','reserva')
      .leftJoinAndSelect('reserva.comprobante','comprobante')
      .leftJoinAndSelect('solicitud.pagos','pagos')
      .where('espacio.propietario_id = :ownerId',{ownerId:owner.id})
      .orderBy('solicitud.fecha_solicitud','DESC')
      .getMany();
    return requests.map(r=>this.panel(r));
  }

  async updateStatus(id:string, updateDto:UpdateBookingStatusDto, owner:Usuario) {
    this.requireRole(owner, RoleName.PROPIETARIO);
    if (![BookingRequestStatus.APROBADA,BookingRequestStatus.RECHAZADA].includes(updateDto.status)) {
      throw new BadRequestException('Solo puedes aprobar o rechazar una solicitud pendiente');
    }
    const reason = (updateDto.motivoRechazo || '').trim();
    if (updateDto.status === BookingRequestStatus.RECHAZADA && reason.length < 8) {
      throw new BadRequestException('Indica un motivo de al menos 8 caracteres');
    }
    return this.requestsRepository.manager.transaction(async manager => {
      const requests = manager.getRepository(SolicitudArriendo);
      const holds = manager.getRepository(Retencion);
      let request = await requests.findOne({where:{id},relations:['publicacion','publicacion.espacio']});
      if (!request) throw new NotFoundException('Solicitud de arriendo no encontrada');
      const space = request.publicacion.espacio;
      if (space.propietarioId !== owner.id) throw new ForbiddenException('No tienes permiso para gestionar esta solicitud');
      // Serializa las decisiones sobre un mismo espacio.
      await manager.query('SELECT id_espacio FROM espacios WHERE id_espacio=$1 FOR UPDATE',[space.id]);
      request = await requests.findOne({where:{id},relations:['publicacion','publicacion.espacio']});
      if (!request || request.estado !== BookingRequestStatus.PENDIENTE_APROBACION) {
        throw new BadRequestException('La solicitud ya fue resuelta');
      }
      if (updateDto.status === BookingRequestStatus.APROBADA) {
        if (request.inicio <= new Date() || request.publicacion.estado !== PublicationStatus.APROBADA) {
          throw new BadRequestException('El período o la publicación ya no está disponible');
        }
        await manager.query(
          `WITH expiradas AS (
             UPDATE retenciones SET estado='EXPIRADA' WHERE espacio_id=$1 AND estado='VIGENTE' AND vence_en<=NOW() RETURNING solicitud_id
           ) UPDATE solicitudes_arriendo SET estado='EXPIRADA' WHERE id_solicitud IN (SELECT solicitud_id FROM expiradas) AND estado='APROBADA'`,
          [space.id],
        );
        const conflict = await manager.query(
          `SELECT 1 FROM reservas WHERE espacio_id=$1 AND estado IN ('CONFIRMADA','FINALIZADA') AND inicio<$3 AND fin>$2
           UNION ALL SELECT 1 FROM retenciones WHERE espacio_id=$1 AND estado='VIGENTE' AND inicio<$3 AND fin>$2
           UNION ALL SELECT 1 FROM bloqueos_excepcionales WHERE espacio_id=$1 AND inicio<$3 AND fin>$2 LIMIT 1`,
          [space.id,request.inicio,request.fin],
        );
        if (conflict.length) throw new BadRequestException('El período se solapa con una reserva, retención o bloqueo');
        await holds.save(holds.create({
          solicitudId:request.id,espacioId:space.id,inicio:request.inicio,fin:request.fin,
          venceEn:new Date(Date.now()+24*3600000),estado:HoldStatus.VIGENTE,
        }));
      }
      request.estado=updateDto.status;
      request.fechaDecision=new Date();
      request.motivoRechazo=updateDto.status===BookingRequestStatus.RECHAZADA?reason:null;
      await requests.save(request);
      return {id:request.id,estado:request.estado};
    });
  }
}
