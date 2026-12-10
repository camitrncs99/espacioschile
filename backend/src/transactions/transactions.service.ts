import { Injectable, NotFoundException, BadRequestException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import { Environment, IntegrationApiKeys, IntegrationCommerceCodes, Options, WebpayPlus } from 'transbank-sdk';
import { Pago, PaymentStatus } from './entities/transaction.entity';
import { SolicitudArriendo, BookingRequestStatus } from '../bookings/entities/booking.entity';
import { rejectConflictingPending } from '../bookings/booking-lifecycle';
import { HoldStatus } from '../bookings/entities/hold.entity';
import { InitiateTransactionDto } from './dto/transaction.dto';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';
import { ownerPayments, adminPayments } from './payment-reports';

@Injectable()
export class TransactionsService {
  constructor(@InjectRepository(Pago) private readonly paymentsRepository: Repository<Pago>) {}

  listOwnerPayments(user: Usuario) {
    return ownerPayments(this.paymentsRepository.manager,user);
  }

  listAdminPayments(user: Usuario) {
    return adminPayments(this.paymentsRepository.manager,user);
  }

  private gateway() {
    if (process.env.NODE_ENV==='production' || process.env.WEBPAY_INTEGRATION!=='true') {
      throw new ForbiddenException('Webpay solo está habilitado en ambiente de integración');
    }
    return new WebpayPlus.Transaction(new Options(
      IntegrationCommerceCodes.WEBPAY_PLUS,IntegrationApiKeys.WEBPAY,Environment.Integration,
    ));
  }

  private async lockRequest(manager:EntityManager,id:string,clientId?:string) {
    const requests=manager.getRepository(SolicitudArriendo);
    const where=clientId?{id,clienteId:clientId}:{id};
    const first=await requests.findOne({where,relations:['publicacion']});
    if(!first)throw new NotFoundException('Solicitud de arriendo no encontrada');
    await manager.query('SELECT id_espacio FROM espacios WHERE id_espacio=$1 FOR UPDATE',[first.publicacion.espacioId]);
    const request=await requests.findOne({where,relations:['publicacion','publicacion.espacio','retencion','reserva']});
    if(!request)throw new NotFoundException('Solicitud de arriendo no encontrada');
    return request;
  }

  private validHold(request:SolicitudArriendo) {
    const h=request.retencion,now=new Date();
    return request.estado===BookingRequestStatus.APROBADA && request.inicio>now &&
      h?.estado===HoldStatus.VIGENTE && h.venceEn>now &&
      h.espacioId===request.publicacion.espacioId &&
      h.inicio.getTime()===request.inicio.getTime() && h.fin.getTime()===request.fin.getTime();
  }

  async initiate(dto:InitiateTransactionDto,client:Usuario) {
    const tx=this.gateway();
    if(!client.usuarioRoles?.some(ur=>ur.rol?.nombre===RoleName.CLIENTE))throw new ForbiddenException('Debes tener rol cliente');
    return this.paymentsRepository.manager.transaction(async manager=>{
      const request=await this.lockRequest(manager,dto.bookingId,client.id);
      if(request.reserva||!this.validHold(request))throw new BadRequestException('No existe una retención vigente para pagar');
      const amount=Number(request.importeTotal);
      if(!Number.isSafeInteger(amount)||amount<=0)throw new BadRequestException('El importe en CLP debe ser un entero positivo');
      const payments=manager.getRepository(Pago);
      const pending=await payments.findOne({where:{solicitudId:request.id,estado:PaymentStatus.PENDIENTE}});
      if(pending){
        if(!pending.tokenWebpay||!/^WP-/.test(pending.ordenCompra))throw new BadRequestException('Existe un pago pendiente ajeno a Webpay');
        const status=await tx.status(pending.tokenWebpay);
        if(status.status==='INITIALIZED'){
          return {token:pending.tokenWebpay,url:'https://webpay3gint.transbank.cl/webpayserver/initTransaction',monto:amount};
        }
        if(status.status==='AUTHORIZED'){
          const result=await this.resolve(manager,request,pending,status);
          return {resultado:result};
        }
        if(!['FAILED','REVERSED','NULLIFIED'].includes(status.status))throw new BadRequestException('Pago anterior pendiente de revisión');
        pending.estado=PaymentStatus.RECHAZADO;pending.fechaResultado=new Date();await payments.save(pending);
      }
      if(await payments.findOneBy({solicitudId:request.id,estado:PaymentStatus.REVISION_ADMIN})){
        throw new BadRequestException('Existe un pago pendiente de revisión administrativa');
      }
      const order='WP-'+randomBytes(11).toString('hex');
      const returnUrl=process.env.WEBPAY_RETURN_URL||'http://localhost:3000/transactions/return';
      let response;
      try{response=await tx.create(order,request.id,amount,returnUrl);}
      catch{throw new ServiceUnavailableException('No fue posible crear la transacción en Webpay de integración');}
      if(!response.token||new URL(response.url).origin!=='https://webpay3gint.transbank.cl'){
        throw new BadRequestException('Respuesta de Webpay de integración inesperada');
      }
      const initiated=await payments.save(payments.create({
        solicitudId:request.id,ordenCompra:order,tokenWebpay:response.token,monto:amount,estado:PaymentStatus.PENDIENTE,
      }));
      await manager.query("INSERT INTO auditoria_acciones(actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'pagos',$2,'INICIAR_PAGO_INTEGRACION',$3::jsonb)",[client.id,initiated.id,JSON.stringify({estado:initiated.estado,solicitudId:request.id,ambiente:'integracion'})]);
      return {token:response.token,url:response.url,monto:amount};
    });
  }

  // El token se verifica contra Transbank; jamás se acepta un estado indicado por el navegador.
  async callback(token:string,aborted:boolean) {
    const tx=this.gateway();
    if(typeof token!=='string'||!/^[a-fA-F0-9]{64}$/.test(token))return 'cancelado';
    return this.paymentsRepository.manager.transaction(async manager=>{
      const payments=manager.getRepository(Pago);
      const first=await payments.findOneBy({tokenWebpay:token});
      if(!first||!first.ordenCompra.startsWith('WP-'))return 'error';
      const request=await this.lockRequest(manager,first.solicitudId);
      const pago=await payments.findOneBy({id:first.id});
      if(!pago)return 'error';
      if(pago.estado===PaymentStatus.APROBADO&&request.reserva?.pagoId===pago.id)return 'aprobado';
      if(pago.estado===PaymentStatus.REVISION_ADMIN)return 'revision';
      if(pago.estado===PaymentStatus.RECHAZADO)return 'rechazado';
      let response;
      try{
        response=aborted?await tx.status(token):await tx.commit(token);
      }catch{
        // Si commit ya ocurrió o hubo un problema de red, consultar la fuente oficial.
        try{response=await tx.status(token);}catch{return 'error';}
      }
      return this.resolve(manager,request,pago,response);
    });
  }

  private async resolve(manager:EntityManager,request:SolicitudArriendo,pago:Pago,response:any):Promise<string>{
    const payments=manager.getRepository(Pago);
    if(response.status==='INITIALIZED')return 'cancelado';
    const authorized=response.status==='AUTHORIZED'&&response.response_code===0;
    if(!authorized){
      if(!['FAILED','REVERSED','NULLIFIED','PARTIALLY_NULLIFIED'].includes(response.status))return 'error';
      pago.estado=PaymentStatus.RECHAZADO;pago.fechaResultado=new Date();await payments.save(pago);
      await manager.query("INSERT INTO auditoria_acciones(actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'pagos',$2,'RECHAZAR_PAGO_INTEGRACION',$3::jsonb)",[request.clienteId,pago.id,JSON.stringify({estado:pago.estado,solicitudId:request.id,ambiente:'integracion'})]);
      return 'rechazado';
    }
    const matches=response.buy_order===pago.ordenCompra&&response.session_id===request.id&&
      Number(response.amount)===Number(pago.monto)&&Number(pago.monto)===Number(request.importeTotal);
    const space=request.publicacion.espacio;
    const conflicts=await manager.query(
      `SELECT 1 FROM reservas WHERE espacio_id=$1 AND estado IN ('CONFIRMADA','FINALIZADA') AND inicio<$3 AND fin>$2
       UNION ALL SELECT 1 FROM bloqueos_excepcionales WHERE espacio_id=$1 AND inicio<$3 AND fin>$2 LIMIT 1`,
      [space.id,request.inicio,request.fin],
    );
    pago.codigoAutorizacion=String(response.authorization_code||'').slice(0,30)||null;
    pago.fechaResultado=new Date();
    if(!matches||!this.validHold(request)||request.reserva||conflicts.length){
      pago.estado=PaymentStatus.REVISION_ADMIN;await payments.save(pago);
      await manager.query("INSERT INTO auditoria_acciones(actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'pagos',$2,'REVISAR_PAGO_INTEGRACION',$3::jsonb)",[request.clienteId,pago.id,JSON.stringify({estado:pago.estado,solicitudId:request.id,ambiente:'integracion'})]);
      return 'revision';
    }
    const COMMISSION_PERCENT = 15;
    const totalCents = Math.round(Number(pago.monto) * 100);
    const commissionCents = Math.floor(
      (totalCents * COMMISSION_PERCENT + 50) / 100
    );
    pago.estado=PaymentStatus.APROBADO;await payments.save(pago);
    const [reserva]=await manager.query(
      `INSERT INTO reservas (solicitud_id,pago_id,espacio_id,inicio,fin,importe_bruto,comision,importe_neto,
         condiciones_pactadas,direccion_acordada,estado)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'CONFIRMADA') RETURNING id_reserva`,
      [request.id,pago.id,space.id,request.inicio,request.fin,(totalCents/100).toFixed(2),
       (commissionCents/100).toFixed(2),((totalCents-commissionCents)/100).toFixed(2),
       request.publicacion.condiciones,[space.direccionPrivada,space.comuna,space.region].join(', ')],
    );
    await manager.query('INSERT INTO comprobantes (reserva_id,pago_id,folio,leyenda_prueba) VALUES ($1,$2,$3,$4)',
      [reserva.id_reserva,pago.id,'WP-'+randomBytes(16).toString('hex'),'WEBPAY AMBIENTE DE INTEGRACIÓN — SIN VALIDEZ TRIBUTARIA — SIN COBRO REAL']);
    await manager.query("UPDATE retenciones SET estado='CONVERTIDA_RESERVA' WHERE id_retencion=$1",[request.retencion.id]);
    await rejectConflictingPending(manager,space.id);
    await manager.query("INSERT INTO auditoria_acciones (actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'reservas',$2,'CONFIRMAR_RESERVA_WEBPAY_INTEGRACION',$3::jsonb)",
      [request.clienteId,reserva.id_reserva,JSON.stringify({pagoId:pago.id,ambiente:'integracion'})]);
    return 'aprobado';
  }
}
