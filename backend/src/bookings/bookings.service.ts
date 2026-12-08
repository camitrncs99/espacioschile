import {
  Injectable,
  OnModuleInit, OnModuleDestroy, Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { assertHabitualAvailability } from '../spaces/habitual-availability';
import { cancelUnpaidBooking, refreshBookingLifecycle, refreshSpaceLifecycle } from './booking-lifecycle';
import { expireBookingKyc } from '../kyc/booking-kyc';
import {
  SolicitudArriendo,
  BookingRequestStatus,
  KycRequestStage,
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
export class BookingsService implements OnModuleInit, OnModuleDestroy {
  private lifecycleTimer: ReturnType<typeof setInterval>;
  private lifecycleRunning = false;
  private readonly logger = new Logger(BookingsService.name);
  onModuleInit() {
    const tick = async () => {
      if(this.lifecycleRunning)return;
      this.lifecycleRunning=true;
      try{await refreshBookingLifecycle(this.requestsRepository.manager);}
      catch{this.logger.warn('No fue posible actualizar el ciclo de reservas; se reintentará.');}
      finally{this.lifecycleRunning=false;}
    };
    this.lifecycleTimer=setInterval(()=>void tick(),30000);
    void tick();
  }
  onModuleDestroy(){if(this.lifecycleTimer)clearInterval(this.lifecycleTimer);}

  cancel(id:string,client:Usuario){
    this.requireRole(client,RoleName.CLIENTE);
    return cancelUnpaidBooking(this.requestsRepository.manager,id,client.id);
  }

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
    await expireBookingKyc(this.requestsRepository.manager, { clientId: client.id });
    return this.requestsRepository.manager.transaction(async manager=>{
    const [clientAccount]=await manager.query("SELECT estado_cuenta FROM usuarios WHERE id_usuario=$1 FOR UPDATE",[client.id]);
    if(clientAccount?.estado_cuenta!=='ACTIVA')throw new ForbiddenException('Cuenta suspendida');
    const requests=manager.getRepository(SolicitudArriendo), publications=manager.getRepository(Publicacion);
    const initial=await publications.findOneBy({id:createDto.publicacionId});
    if(!initial)throw new NotFoundException('La publicación solicitada no existe');
    await manager.query('SELECT id_espacio FROM espacios WHERE id_espacio=$1 FOR UPDATE',[initial.espacioId]);
    await refreshSpaceLifecycle(manager,initial.espacioId);
    const publicacion = await publications.findOne({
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

    const [ownerAccount]=await manager.query("SELECT estado_cuenta,estado_verificacion FROM usuarios WHERE id_usuario=$1",[publicacion.espacio.propietarioId]);
    if(!ownerAccount || ownerAccount.estado_cuenta!=='ACTIVA' || ownerAccount.estado_verificacion!=='VERIFICADO'){
      throw new BadRequestException('El propietario ya no está habilitado para recibir solicitudes');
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

    await assertHabitualAvailability(manager,publicacion.espacioId,start,end);

    const conflictingReservation = await manager.getRepository(Reserva)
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

    const conflictingHold = await manager.getRepository(Retencion)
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
    const blocked = await manager.query(
      'SELECT 1 FROM bloqueos_excepcionales WHERE espacio_id=$1 AND inicio<$3 AND fin>$2 LIMIT 1',
      [publicacion.espacioId,start,end],
    );
    if (blocked.length) throw new BadRequestException('El espacio tiene un bloqueo de disponibilidad en ese período');
    const duplicate = await requests.findOneBy({
      publicacionId:publicacion.id, clienteId:client.id, inicio:start, fin:end,
      estado:In([BookingRequestStatus.PENDIENTE_APROBACION, BookingRequestStatus.EN_VERIFICACION_KYC]),
    });
    if (duplicate) throw new BadRequestException('Ya enviaste una solicitud para este período');
    const diffHours = (end.getTime() - start.getTime()) / 3600000;
    if (publicacion.modalidad === PricingModality.HORA && (!Number.isInteger(diffHours) || start.getUTCMinutes() !== 0 || start.getUTCSeconds() !== 0 || start.getUTCMilliseconds() !== 0 || end.getUTCMinutes() !== 0 || end.getUTCSeconds() !== 0 || end.getUTCMilliseconds() !== 0)) {
      throw new BadRequestException('Para arriendos por hora, selecciona un intervalo de horas completas');
    }
    const divisor = { HORA:1, DIA:24, SEMANA:168, MES:720 }[publicacion.modalidad];
    const cantidadUnidades = Math.max(1, Math.ceil(diffHours / divisor));
    const importeTotal =
      cantidadUnidades * Number(publicacion.precioUnitario);

    const request = requests.create({
      publicacionId: publicacion.id,
      clienteId: client.id,
      inicio: start,
      fin: end,
      proposito: purpose,
      cantidadUnidades,
      importeTotal,
      estado: BookingRequestStatus.PENDIENTE_APROBACION,
    });

    const saved=await requests.save(request);
    await manager.query("INSERT INTO auditoria_acciones(actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'solicitudes_arriendo',$2,'CREAR_SOLICITUD',$3::jsonb)",[client.id,saved.id,JSON.stringify({estado:saved.estado,publicacionId:publicacion.id})]);
    return saved;
    });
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
      tituloEspacio:request.publicacion?.titulo, emailCliente:request.cliente?.email, clienteId:request.clienteId,
      modalidad:request.publicacion?.modalidad, precioBase:Number(request.publicacion?.precioUnitario),
      importeTotal:Number(request.importeTotal), cantidadUnidades:request.cantidadUnidades,
      fechaInicio:request.inicio, fechaTermino:request.fin, fechaSolicitud:request.fechaSolicitud,
      estado, proposito:request.proposito, motivoRechazo:request.motivoRechazo,
      requiereVerificacion:request.requiereVerificacion, kycEtapa:request.kycEtapa,
      fechaLimiteVerificacion:request.kycVenceEn,
      clienteKycStatus:request.cliente?.estadoVerificacion,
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
    await expireBookingKyc(this.requestsRepository.manager, { clientId: client.id });
    await refreshBookingLifecycle(this.requestsRepository.manager,{clientId:client.id});
    const requests = await this.requestsRepository.find({
      where:{clienteId:client.id},
      relations:['publicacion','retencion','reserva','reserva.comprobante','pagos'],
      order:{fechaSolicitud:'DESC'},
    });
    return requests.map(r=>this.panel(r));
  }

  async findOwnerRequests(owner: Usuario) {
    this.requireRole(owner, RoleName.PROPIETARIO);
    await expireBookingKyc(this.requestsRepository.manager, { ownerId: owner.id });
    await refreshBookingLifecycle(this.requestsRepository.manager,{ownerId:owner.id});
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

  async requireVerification(id: string, owner: Usuario) {
    this.requireRole(owner, RoleName.PROPIETARIO);
    if (process.env.KYC_DEMO !== 'true' || process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('La verificación de prueba no está habilitada');
    }
    return this.requestsRepository.manager.transaction(async manager => {
      const [first] = await manager.query(
        `SELECT s.cliente_id FROM solicitudes_arriendo s JOIN publicaciones p ON p.id_publicacion=s.publicacion_id
         JOIN espacios e ON e.id_espacio=p.espacio_id WHERE s.id_solicitud=$1 AND e.propietario_id=$2`,
        [id, owner.id],
      );
      if (!first) throw new NotFoundException('Solicitud no encontrada');
      const [account] = await manager.query('SELECT estado_verificacion,estado_cuenta FROM usuarios WHERE id_usuario=$1 FOR UPDATE', [first.cliente_id]);
      const [request] = await manager.query('SELECT estado,requiere_verificacion,inicio FROM solicitudes_arriendo WHERE id_solicitud=$1 FOR UPDATE', [id]);
      if (!request || request.estado !== 'PENDIENTE_APROBACION' || request.requiere_verificacion || new Date(request.inicio) <= new Date()) {
        throw new BadRequestException('Esta solicitud no admite una nueva verificación');
      }
      if (account?.estado_cuenta !== 'ACTIVA') throw new ForbiddenException('La cuenta del cliente está suspendida');
      if (account.estado_verificacion === 'VERIFICADO') throw new BadRequestException('El cliente ya tiene su identidad verificada');
      const [pending] = await manager.query("SELECT id_verificacion FROM verificaciones_identidad WHERE usuario_id=$1 AND estado='EN_VERIFICACION'", [first.cliente_id]);
      await manager.query(
        `UPDATE solicitudes_arriendo SET estado='EN_VERIFICACION_KYC',requiere_verificacion=true,
           kyc_solicitado_en=clock_timestamp(),kyc_etapa=$2,verificacion_id=$3,
           kyc_vence_en=CASE WHEN $3::uuid IS NULL THEN clock_timestamp()+INTERVAL '48 hours' ELSE NULL END
         WHERE id_solicitud=$1`,
        [id,pending?'EN_REVISION_1':'ESPERANDO_ENVIO_1',pending?.id_verificacion || null],
      );
      await manager.query("INSERT INTO auditoria_acciones (actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'solicitudes_arriendo',$2,'EXIGIR_VERIFICACION_DEMO','{}'::jsonb)",[owner.id,id]);
      return { id, estado:'EN_VERIFICACION_KYC' };
    });
  }

  async updateStatus(id:string, updateDto:UpdateBookingStatusDto, owner:Usuario) {
    this.requireRole(owner, RoleName.PROPIETARIO);
    if (![BookingRequestStatus.APROBADA,BookingRequestStatus.RECHAZADA].includes(updateDto.status)) {
      throw new BadRequestException('Solo puedes aprobar o rechazar una solicitud pendiente');
    }
    await expireBookingKyc(this.requestsRepository.manager, { ownerId: owner.id });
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
      // El cliente se bloquea primero, igual que en el flujo KYC.
      const [account] = await manager.query('SELECT estado_verificacion,estado_cuenta FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[request.clienteId]);
      // Serializa las decisiones sobre un mismo espacio.
      await manager.query('SELECT id_espacio FROM espacios WHERE id_espacio=$1 FOR UPDATE',[space.id]);
      await refreshSpaceLifecycle(manager,space.id);
      request = await requests.findOne({where:{id},relations:['publicacion','publicacion.espacio']});
      const correctionRejection = request?.estado === BookingRequestStatus.EN_VERIFICACION_KYC &&
        request.kycEtapa === KycRequestStage.ESPERANDO_REENVIO_2 &&
        updateDto.status === BookingRequestStatus.RECHAZADA && request.kycVenceEn &&
        new Date(request.kycVenceEn) > new Date();
      if (!request || (request.estado !== BookingRequestStatus.PENDIENTE_APROBACION && !correctionRejection)) {
        throw new BadRequestException('La solicitud no admite esta decisión; revisa su estado de verificación');
      }
      if (updateDto.status === BookingRequestStatus.APROBADA && account?.estado_cuenta !== 'ACTIVA') {
        throw new ForbiddenException('La cuenta del cliente está suspendida');
      }
      if (updateDto.status === BookingRequestStatus.APROBADA && request.requiereVerificacion &&
          (request.kycEtapa !== KycRequestStage.APROBADA || account?.estado_verificacion !== 'VERIFICADO')) {
        throw new BadRequestException('Debes esperar la aprobación de identidad del cliente');
      }
      if (correctionRejection) {
        request.kycVenceEn = null;
        request.kycEtapa = KycRequestStage.RECHAZADA_DEFINITIVA;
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
        await assertHabitualAvailability(manager,space.id,request.inicio,request.fin);
        const conflict = await manager.query(
          `SELECT 1 FROM reservas WHERE espacio_id=$1 AND estado IN ('CONFIRMADA','FINALIZADA') AND inicio<$3 AND fin>$2
           UNION ALL SELECT 1 FROM retenciones WHERE espacio_id=$1 AND estado='VIGENTE' AND inicio<$3 AND fin>$2
           UNION ALL SELECT 1 FROM bloqueos_excepcionales WHERE espacio_id=$1 AND inicio<$3 AND fin>$2 LIMIT 1`,
          [space.id,request.inicio,request.fin],
        );
        if (conflict.length) throw new BadRequestException('El período se solapa con una reserva, retención o bloqueo');
        await holds.save(holds.create({
          solicitudId:request.id,espacioId:space.id,inicio:request.inicio,fin:request.fin,
          venceEn:new Date(Math.min(Date.now()+24*3600000,request.inicio.getTime())),estado:HoldStatus.VIGENTE,
        }));
      }
      request.estado=updateDto.status;
      request.fechaDecision=new Date();
      request.motivoRechazo=updateDto.status===BookingRequestStatus.RECHAZADA?reason:null;
      await requests.save(request);
      await manager.query("INSERT INTO auditoria_acciones(actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'solicitudes_arriendo',$2,$3,$4::jsonb)",[owner.id,id,updateDto.status===BookingRequestStatus.APROBADA?'APROBAR_SOLICITUD':'RECHAZAR_SOLICITUD',JSON.stringify({estado:request.estado,motivo:request.motivoRechazo})]);
      return {id:request.id,estado:request.estado};
    });
  }
}
