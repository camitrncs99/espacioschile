import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  OneToOne,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
  Unique,
} from 'typeorm';
import { SolicitudArriendo } from './booking.entity';
import { Pago } from '../../transactions/entities/transaction.entity';
import { Espacio } from '../../spaces/entities/space.entity';
import { Comprobante } from '../../transactions/entities/receipt.entity';
import { Valoracion } from './review.entity';

export enum ReservationStatus {
  CONFIRMADA = 'CONFIRMADA',
  FINALIZADA = 'FINALIZADA',
  CANCELADA = 'CANCELADA',
}

@Entity({ name: 'reservas' })
@Unique('uq_reserva_pago_compuesta', ['id', 'pagoId'])
@Index('idx_reservas_espacio_estado_periodo', ['espacioId', 'estado', 'inicio', 'fin'])
export class Reserva {
  @PrimaryGeneratedColumn('uuid', { name: 'id_reserva' })
  id: string;

  @Column({ name: 'solicitud_id', type: 'uuid', unique: true })
  solicitudId: string;

  @Column({ name: 'pago_id', type: 'uuid', unique: true })
  pagoId: string;

  @Column({ name: 'espacio_id', type: 'uuid' })
  espacioId: string;

  @Column({ type: 'timestamptz' })
  inicio: Date;

  @Column({ type: 'timestamptz' })
  fin: Date;

  @Column({ name: 'importe_bruto', type: 'numeric', precision: 12, scale: 2 })
  importeBruto: number;

  
  @Column({ name: 'comision', type: 'numeric', precision: 12, scale: 2 })
  comision: number;

  @Column({ name: 'comision_porcentaje', type: 'smallint', default: 15 })
  comisionPorcentaje: number;

  @Column({ name: 'importe_neto', type: 'numeric', precision: 12, scale: 2 })
  importeNeto: number;

  @Column({ name: 'condiciones_pactadas', type: 'text', nullable: true })
  condicionesPactadas: string | null;

  @Column({ name: 'direccion_acordada', type: 'text' })
  direccionAcordada: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: ReservationStatus.CONFIRMADA,
  })
  estado: ReservationStatus;

  @CreateDateColumn({ name: 'fecha_confirmacion', type: 'timestamptz' })
  fechaConfirmacion: Date;

  @Column({ name: 'fecha_cancelacion', type: 'timestamptz', nullable: true })
  fechaCancelacion: Date | null;

  @Column({ name: 'motivo_cancelacion', type: 'text', nullable: true })
  motivoCancelacion: string | null;

  @Column({ name: 'resolucion_devolucion', type: 'text', nullable: true })
  resolucionDevolucion: string | null;

  @OneToOne(() => SolicitudArriendo, (solicitud) => solicitud.reserva, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'solicitud_id', referencedColumnName: 'id' })
  solicitud: SolicitudArriendo;

  @OneToOne(() => Pago, (pago) => pago.reserva, { onDelete: 'RESTRICT' })
  @JoinColumn([
    { name: 'pago_id', referencedColumnName: 'id' },
    { name: 'solicitud_id', referencedColumnName: 'solicitudId' },
  ])
  pago: Pago;

  @ManyToOne(() => Espacio, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'espacio_id', referencedColumnName: 'id' })
  espacio: Espacio;

  @OneToOne(() => Comprobante, (comprobante) => comprobante.reserva)
  comprobante: Comprobante;

  @OneToMany(() => Valoracion, (valoracion) => valoracion.reserva)
  valoraciones: Valoracion[];
}
