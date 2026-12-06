import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  OneToOne,
  JoinColumn,
} from 'typeorm';
import { Reserva } from '../../bookings/entities/reservation.entity';
import { Pago } from './transaction.entity';

@Entity({ name: 'comprobantes' })
export class Comprobante {
  @PrimaryGeneratedColumn('uuid', { name: 'id_comprobante' })
  id: string;

  @Column({ name: 'reserva_id', type: 'uuid', unique: true })
  reservaId: string;

  @Column({ name: 'pago_id', type: 'uuid', unique: true })
  pagoId: string;

  @Column({ type: 'varchar', length: 50, unique: true })
  folio: string;

  @Column({ name: 'archivo_url', type: 'text', nullable: true })
  archivoUrl: string | null;

  @CreateDateColumn({ name: 'fecha_emision', type: 'timestamptz' })
  fechaEmision: Date;

  @Column({ name: 'leyenda_prueba', type: 'text' })
  leyendaPrueba: string;

  @OneToOne(() => Reserva, (reserva) => reserva.comprobante, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn([
    { name: 'reserva_id', referencedColumnName: 'id' },
    { name: 'pago_id', referencedColumnName: 'pagoId' },
  ])
  reserva: Reserva;

  @OneToOne(() => Pago, (pago) => pago.comprobante, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'pago_id', referencedColumnName: 'id' })
  pago: Pago;
}
