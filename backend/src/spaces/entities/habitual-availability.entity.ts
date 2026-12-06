import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Espacio } from './space.entity';

@Entity({ name: 'disponibilidad_habitual' })
@Index('idx_disponibilidad_espacio_dia', ['espacioId', 'diaSemana'])
export class DisponibilidadHabitual {
  @PrimaryGeneratedColumn('uuid', { name: 'id_disponibilidad' })
  id: string;

  @Column({ name: 'espacio_id', type: 'uuid' })
  espacioId: string;

  @Column({ name: 'dia_semana', type: 'smallint' })
  diaSemana: number;

  @Column({ name: 'hora_inicio', type: 'time' })
  horaInicio: string;

  @Column({ name: 'hora_fin', type: 'time' })
  horaFin: string;

  @ManyToOne(() => Espacio, (espacio) => espacio.disponibilidadesHabituales, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'espacio_id', referencedColumnName: 'id' })
  espacio: Espacio;
}
