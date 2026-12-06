import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Pago, PaymentStatus } from './entities/transaction.entity';
import {
  SolicitudArriendo,
  BookingRequestStatus,
} from '../bookings/entities/booking.entity';
import {
  InitiateTransactionDto,
  ConfirmTransactionDto,
} from './dto/transaction.dto';
import { Usuario } from '../users/entities/user.entity';

@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Pago)
    private readonly paymentsRepository: Repository<Pago>,
    @InjectRepository(SolicitudArriendo)
    private readonly requestsRepository: Repository<SolicitudArriendo>,
  ) {}

  async initiate(dto: InitiateTransactionDto, client: Usuario) {
    const request = await this.requestsRepository.findOne({
      where: { id: dto.bookingId, clienteId: client.id },
    });

    if (!request) {
      throw new NotFoundException('Solicitud de arriendo no encontrada');
    }

    if (request.estado !== BookingRequestStatus.APROBADA) {
      throw new BadRequestException(
        'La solicitud no está aprobada para iniciar el pago',
      );
    }

    const ordenCompra = `BO-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const tokenWebpay = `simulated_token_${ordenCompra}`;

    const pago = this.paymentsRepository.create({
      solicitudId: request.id,
      ordenCompra,
      tokenWebpay,
      monto: request.importeTotal,
      estado: PaymentStatus.PENDIENTE,
    });

    await this.paymentsRepository.save(pago);

    return {
      url: 'https://webpay3gint.transbank.cl/rswebpaytransaction/api/webpay/v1.2/transactions',
      token: tokenWebpay,
    };
  }

  async confirm(dto: ConfirmTransactionDto) {
    const pago = await this.paymentsRepository.findOne({
      where: { tokenWebpay: dto.tbkToken },
      relations: ['solicitud'],
    });

    if (!pago) {
      throw new NotFoundException('Transacción no encontrada');
    }

    if (pago.estado !== PaymentStatus.PENDIENTE) {
      throw new BadRequestException('La transacción ya fue procesada');
    }

    pago.estado = PaymentStatus.APROBADO;
    pago.codigoAutorizacion = Math.floor(
      100000 + Math.random() * 900000,
    ).toString();
    pago.fechaResultado = new Date();

    return await this.paymentsRepository.save(pago);
  }
}
