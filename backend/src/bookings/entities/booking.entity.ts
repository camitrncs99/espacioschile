import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  OneToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { Publicacion } from '../../spaces/entities/publication.entity';
import { Usuario } from '../../users/entities/user.entity';
import { VerificacionIdentidad } from '../../users/entities/identity-verification.entity';
import { Retencion } from './hold.entity';
import { Pago } from '../../transactions/entities/transaction.entity';
import { Reserva } from './reservation.entity';

export enum BookingRequestStatus {
  PENDIENTE_APROBACION = 'PENDIENTE_APROBACION',
  EN_VERIFICACION_KYC = 'EN_VERIFICACION_KYC',
  APROBADA = 'APROBADA',
  RECHAZADA = 'RECHAZADA',
  CANCELADA = 'CANCELADA',
  EXPIRADA = 'EXPIRADA',
}

export enum KycRequestStage {
  NO_REQUERIDA = 'NO_REQUERIDA',
  ESPERANDO_ENVIO_1 = 'ESPERANDO_ENVIO_1',
  EN_REVISION_1 = 'EN_REVISION_1',
  ESPERANDO_REENVIO_2 = 'ESPERANDO_REENVIO_2',
  EN_REVISION_2 = 'EN_REVISION_2',
  APROBADA = 'APROBADA',
  RECHAZADA_DEFINITIVA = 'RECHAZADA_DEFINITIVA',
  PLAZO_VENCIDO = 'PLAZO_VENCIDO',
}

@Entity({ name: 'solicitudes_arriendo' })
@Index('idx_solicitudes_publicacion_estado', ['publicacionId', 'estado'])
@Index('idx_solicitudes_cliente_estado', ['clienteId', 'estado'])
@Index('idx_solicitudes_kyc_vence', ['kycVenceEn'])
export class SolicitudArriendo {
  @PrimaryGeneratedColumn('uuid', { name: 'id_solicitud' })
  id: string;

  @Column({ name: 'publicacion_id', type: 'uuid' })
  publicacionId: string;

  @Column({ name: 'cliente_id', type: 'uuid' })
  clienteId: string;

  @Column({ type: 'timestamptz' })
  inicio: Date;

  @Column({ type: 'timestamptz' })
  fin: Date;

  @Column({ type: 'text' })
  proposito: string;

  @Column({ name: 'cantidad_unidades', type: 'integer' })
  cantidadUnidades: number;

  @Column({ name: 'importe_total', type: 'numeric', precision: 12, scale: 2 })
  importeTotal: number;

  @Column({
    type: 'varchar',
    length: 30,
    default: BookingRequestStatus.PENDIENTE_APROBACION,
  })
  estado: BookingRequestStatus;

  @Column({ name: 'motivo_rechazo', type: 'text', nullable: true })
  motivoRechazo: string | null;

  @CreateDateColumn({ name: 'fecha_solicitud', type: 'timestamptz' })
  fechaSolicitud: Date;

  @Column({ name: 'fecha_decision', type: 'timestamptz', nullable: true })
  fechaDecision: Date | null;

  @Column({ name: 'requiere_verificacion', type: 'boolean', default: false })
  requiereVerificacion: boolean;

  @Column({ name: 'verificacion_id', type: 'uuid', nullable: true })
  verificacionId: string | null;

  @Column({ name: 'kyc_solicitado_en', type: 'timestamptz', nullable: true })
  kycSolicitadoEn: Date | null;

  @Column({ name: 'kyc_vence_en', type: 'timestamptz', nullable: true })
  kycVenceEn: Date | null;

  @Column({ name: 'kyc_etapa', type: 'varchar', length: 30, nullable: true })
  kycEtapa: KycRequestStage | null;

  @ManyToOne(() => Publicacion, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'publicacion_id', referencedColumnName: 'id' })
  publicacion: Publicacion;

  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'cliente_id', referencedColumnName: 'id' })
  cliente: Usuario;

  @ManyToOne(() => VerificacionIdentidad, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn([
    { name: 'verificacion_id', referencedColumnName: 'id' },
    { name: 'cliente_id', referencedColumnName: 'usuarioId' },
  ])
  verificacion: VerificacionIdentidad | null;

  @OneToOne(() => Retencion, (retencion) => retencion.solicitud)
  retencion: Retencion;

  @OneToMany(() => Pago, (pago) => pago.solicitud)
  pagos: Pago[];

  @OneToOne(() => Reserva, (reserva) => reserva.solicitud)
  reserva: Reserva;
}

export { SolicitudArriendo as Booking, BookingRequestStatus as BookingStatus };
