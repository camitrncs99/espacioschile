import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  OneToOne,
  JoinColumn,
  Index,
  Unique,
} from 'typeorm';
import { SolicitudArriendo } from '../../bookings/entities/booking.entity';
import { Reserva } from '../../bookings/entities/reservation.entity';
import { Comprobante } from './receipt.entity';

export enum PaymentStatus {
  PENDIENTE = 'PENDIENTE',
  APROBADO = 'APROBADO',
  RECHAZADO = 'RECHAZADO',
  REVISION_ADMIN = 'REVISION_ADMIN',
}

@Entity({ name: 'pagos' })
@Unique('uq_pago_solicitud_compuesta', ['id', 'solicitudId'])
@Index('idx_pagos_solicitud_estado', ['solicitudId', 'estado'])
export class Pago {
  @PrimaryGeneratedColumn('uuid', { name: 'id_pago' })
  id: string;

  @Column({ name: 'solicitud_id', type: 'uuid' })
  solicitudId: string;

  @Column({ name: 'orden_compra', type: 'varchar', length: 80, unique: true })
  ordenCompra: string;

  @Column({
    name: 'token_webpay',
    type: 'varchar',
    length: 120,
    unique: true,
    nullable: true,
  })
  tokenWebpay: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  monto: number;

  @Column({ type: 'varchar', length: 20, default: PaymentStatus.PENDIENTE })
  estado: PaymentStatus;

  @Column({
    name: 'codigo_autorizacion',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  codigoAutorizacion: string | null;

  @CreateDateColumn({ name: 'fecha_inicio', type: 'timestamptz' })
  fechaInicio: Date;

  @Column({ name: 'fecha_resultado', type: 'timestamptz', nullable: true })
  fechaResultado: Date | null;

  @ManyToOne(() => SolicitudArriendo, (solicitud) => solicitud.pagos, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'solicitud_id', referencedColumnName: 'id' })
  solicitud: SolicitudArriendo;

  @OneToOne(() => Reserva, (reserva) => reserva.pago)
  reserva: Reserva;

  @OneToOne(() => Comprobante, (comprobante) => comprobante.pago)
  comprobante: Comprobante;
}

export { Pago as Transaction };
