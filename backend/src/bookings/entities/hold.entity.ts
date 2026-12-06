import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  OneToOne,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { SolicitudArriendo } from './booking.entity';
import { Espacio } from '../../spaces/entities/space.entity';

export enum HoldStatus {
  VIGENTE = 'VIGENTE',
  CONVERTIDA_RESERVA = 'CONVERTIDA_RESERVA',
  EXPIRADA = 'EXPIRADA',
  LIBERADA = 'LIBERADA',
}

@Entity({ name: 'retenciones' })
@Index('idx_retenciones_espacio_estado', ['espacioId', 'estado', 'venceEn'])
export class Retencion {
  @PrimaryGeneratedColumn('uuid', { name: 'id_retencion' })
  id: string;

  @Column({ name: 'solicitud_id', type: 'uuid', unique: true })
  solicitudId: string;

  @Column({ name: 'espacio_id', type: 'uuid' })
  espacioId: string;

  @Column({ type: 'timestamptz' })
  inicio: Date;

  @Column({ type: 'timestamptz' })
  fin: Date;

  @Column({ name: 'vence_en', type: 'timestamptz' })
  venceEn: Date;

  @CreateDateColumn({ name: 'creada_en', type: 'timestamptz' })
  creadaEn: Date;

  @Column({ type: 'varchar', length: 20, default: HoldStatus.VIGENTE })
  estado: HoldStatus;

  @OneToOne(() => SolicitudArriendo, (solicitud) => solicitud.retencion, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'solicitud_id', referencedColumnName: 'id' })
  solicitud: SolicitudArriendo;

  @ManyToOne(() => Espacio, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'espacio_id', referencedColumnName: 'id' })
  espacio: Espacio;
}
