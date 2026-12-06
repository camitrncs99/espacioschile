import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingsService } from './bookings.service';
import { BookingsController } from './bookings.controller';
import { SolicitudArriendo } from './entities/booking.entity';
import { Retencion } from './entities/hold.entity';
import { Reserva } from './entities/reservation.entity';
import { Publicacion } from '../spaces/entities/publication.entity';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SolicitudArriendo,
      Retencion,
      Reserva,
      Publicacion,
    ]),
    AuthModule,
  ],
  controllers: [BookingsController],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
