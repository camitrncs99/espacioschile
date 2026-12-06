import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Espacio } from './space.entity';

@Entity({ name: 'bloqueos_excepcionales' })
@Index('idx_bloqueos_espacio_periodo', ['espacioId', 'inicio', 'fin'])
export class BloqueoExcepcional {
  @PrimaryGeneratedColumn('uuid', { name: 'id_bloqueo' })
  id: string;

  @Column({ name: 'espacio_id', type: 'uuid' })
  espacioId: string;

  @Column({ type: 'timestamptz' })
  inicio: Date;

  @Column({ type: 'timestamptz' })
  fin: Date;

  @Column({ type: 'text', nullable: true })
  motivo: string | null;

  @ManyToOne(() => Espacio, (espacio) => espacio.bloqueosExcepcionales, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'espacio_id', referencedColumnName: 'id' })
  espacio: Espacio;
}
