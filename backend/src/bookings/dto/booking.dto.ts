import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { BookingRequestStatus } from '../entities/booking.entity';

export class CreateBookingDto {
  @IsUUID('4', { message: 'El ID de la publicación debe ser un UUID válido' })
  publicacionId: string;

  @IsDateString(
    {},
    { message: 'La fecha de inicio debe tener formato ISO válido' },
  )
  startDate: string;

  @IsDateString(
    {},
    { message: 'La fecha de fin debe tener formato ISO válido' },
  )
  endDate: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  cantidadUnidades?: number;

  @IsNotEmpty({ message: 'El propósito del arriendo es obligatorio' })
  @IsString()
  purpose: string;
}

export class UpdateBookingStatusDto {
  @IsEnum(BookingRequestStatus, {
    message: 'El nuevo estado debe ser APROBADA o RECHAZADA',
  })
  status: BookingRequestStatus;

  @IsOptional()
  @IsString()
  motivoRechazo?: string;
}
