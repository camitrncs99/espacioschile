import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TransactionsService } from './transactions.service';
import { TransactionsController } from './transactions.controller';
import { Pago } from './entities/transaction.entity';
import { Comprobante } from './entities/receipt.entity';
import { AuthModule } from '../auth/auth.module';
import { BookingsModule } from '../bookings/bookings.module';
import { SolicitudArriendo } from '../bookings/entities/booking.entity';
import { Reserva } from '../bookings/entities/reservation.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Pago, Comprobante, SolicitudArriendo, Reserva]),
    AuthModule,
    BookingsModule,
  ],
  controllers: [TransactionsController],
  providers: [TransactionsService],
})
export class TransactionsModule {}
