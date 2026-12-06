import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  OneToOne,
  OneToMany,
  ManyToOne,
  JoinColumn,
  Index,
  Unique,
} from 'typeorm';
import { Espacio } from './space.entity';
import { Usuario } from '../../users/entities/user.entity';
import { Fotografia } from './space-image.entity';

export enum PricingModality {
  HORA = 'HORA',
  DIA = 'DIA',
  SEMANA = 'SEMANA',
  MES = 'MES',
}

export enum PublicationStatus {
  PENDIENTE_REVISION = 'PENDIENTE_REVISION',
  APROBADA = 'APROBADA',
  RECHAZADA = 'RECHAZADA',
  INACTIVA = 'INACTIVA',
}

@Entity({ name: 'publicaciones' })
@Unique('uq_publicacion_espacio', ['id', 'espacioId'])
@Index('idx_publicaciones_estado', ['estado'])
@Index('idx_publicaciones_modalidad_precio', ['modalidad', 'precioUnitario'])
export class Publicacion {
  @PrimaryGeneratedColumn('uuid', { name: 'id_publicacion' })
  id: string;

  @Column({ name: 'espacio_id', type: 'uuid', unique: true })
  espacioId: string;

  @Column({ name: 'revisor_id', type: 'uuid', nullable: true })
  revisorId: string | null;

  @Column({ type: 'varchar', length: 150 })
  titulo: string;

  @Column({ type: 'text' })
  descripcion: string;

  @Column({ type: 'varchar', length: 10 })
  modalidad: PricingModality;

  @Column({
    name: 'precio_unitario',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  precioUnitario: number;

  @Column({ type: 'text', nullable: true })
  condiciones: string | null;

  @Column({
    type: 'varchar',
    length: 25,
    default: PublicationStatus.PENDIENTE_REVISION,
  })
  estado: PublicationStatus;

  @Column({ name: 'motivo_revision', type: 'text', nullable: true })
  motivoRevision: string | null;

  @CreateDateColumn({ name: 'fecha_publicacion', type: 'timestamptz' })
  fechaPublicacion: Date;

  @Column({ name: 'fecha_revision', type: 'timestamptz', nullable: true })
  fechaRevision: Date | null;

  @OneToOne(() => Espacio, (espacio) => espacio.publicacion, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'espacio_id', referencedColumnName: 'id' })
  espacio: Espacio;

  @ManyToOne(() => Usuario, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'revisor_id', referencedColumnName: 'id' })
  revisor: Usuario | null;

  @OneToMany(() => Fotografia, (foto) => foto.publicacion, { cascade: true })
  fotografias: Fotografia[];
}
