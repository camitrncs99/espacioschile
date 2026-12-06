import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Usuario } from '../../users/entities/user.entity';

@Entity({ name: 'auditoria_acciones' })
@Index('idx_auditoria_entidad_objeto', ['entidad', 'identificadorObjeto'])
@Index('idx_auditoria_actor', ['actorId'])
@Index('idx_auditoria_fecha', ['fecha'])
export class AuditoriaAccion {
  @PrimaryGeneratedColumn('uuid', { name: 'id_evento' })
  id: string;

  @Column({ name: 'actor_id', type: 'uuid', nullable: true })
  actorId: string | null;

  @Column({ type: 'varchar', length: 60 })
  entidad: string;

  @Column({ name: 'identificador_objeto', type: 'uuid' })
  identificadorObjeto: string;

  @Column({ type: 'varchar', length: 80 })
  accion: string;

  @Column({ type: 'jsonb', nullable: true })
  detalle: Record<string, any> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  fecha: Date;

  @ManyToOne(() => Usuario, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'actor_id', referencedColumnName: 'id' })
  actor: Usuario | null;
}
