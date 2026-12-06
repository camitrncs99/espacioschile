import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
  Unique,
} from 'typeorm';
import { Usuario } from './user.entity';

export enum IdentityVerificationStatus {
  EN_VERIFICACION = 'EN_VERIFICACION',
  VERIFICADO = 'VERIFICADO',
  RECHAZADO = 'RECHAZADO',
  REVOCADA = 'REVOCADA',
}

@Entity({ name: 'verificaciones_identidad' })
@Unique('uq_verificacion_usuario', ['id', 'usuarioId'])
@Index('idx_verificaciones_usuario_estado', ['usuarioId', 'estado'])
@Index('idx_verificaciones_estado', ['estado'])
export class VerificacionIdentidad {
  @PrimaryGeneratedColumn('uuid', { name: 'id_verificacion' })
  id: string;

  @Column({ name: 'usuario_id', type: 'uuid' })
  usuarioId: string;

  @Column({ name: 'revisor_id', type: 'uuid', nullable: true })
  revisorId: string | null;

  @Column({ name: 'doc_frente_key', type: 'text', nullable: true })
  docFrenteKey: string | null;

  @Column({ name: 'doc_reverso_key', type: 'text', nullable: true })
  docReversoKey: string | null;

  @Column({ name: 'selfie_key', type: 'text', nullable: true })
  selfieKey: string | null;

  @Column({
    type: 'varchar',
    length: 20,
    default: IdentityVerificationStatus.EN_VERIFICACION,
  })
  estado: IdentityVerificationStatus;

  @Column({ name: 'motivo_decision', type: 'text', nullable: true })
  motivoDecision: string | null;

  @CreateDateColumn({ name: 'fecha_solicitud', type: 'timestamptz' })
  fechaSolicitud: Date;

  @Column({ name: 'fecha_resolucion', type: 'timestamptz', nullable: true })
  fechaResolucion: Date | null;

  @ManyToOne(() => Usuario, (usuario) => usuario.verificaciones, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'usuario_id', referencedColumnName: 'id' })
  usuario: Usuario;

  @ManyToOne(() => Usuario, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'revisor_id', referencedColumnName: 'id' })
  revisor: Usuario | null;
}
