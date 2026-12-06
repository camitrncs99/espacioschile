import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
  Unique,
} from 'typeorm';
import { Reserva } from './reservation.entity';
import { Usuario } from '../../users/entities/user.entity';
import { Espacio } from '../../spaces/entities/space.entity';

@Entity({ name: 'valoraciones' })
@Unique('uq_valoraciones_reserva_autor', ['reservaId', 'autorId'])
@Index('idx_valoraciones_espacio_visible', ['espacioId', 'visible'])
@Index('idx_valoraciones_destinatario_visible', ['destinatarioId', 'visible'])
export class Valoracion {
  @PrimaryGeneratedColumn('uuid', { name: 'id_valoracion' })
  id: string;

  @Column({ name: 'reserva_id', type: 'uuid' })
  reservaId: string;

  @Column({ name: 'autor_id', type: 'uuid' })
  autorId: string;

  @Column({ name: 'destinatario_id', type: 'uuid' })
  destinatarioId: string;

  @Column({ name: 'espacio_id', type: 'uuid', nullable: true })
  espacioId: string | null;

  @Column({ type: 'smallint' })
  puntuacion: number;

  @Column({ type: 'text', nullable: true })
  comentario: string | null;

  @Column({ type: 'boolean', default: true })
  visible: boolean;

  @Column({ name: 'motivo_ocultacion', type: 'text', nullable: true })
  motivoOcultacion: string | null;

  @ManyToOne(() => Reserva, (reserva) => reserva.valoraciones, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'reserva_id', referencedColumnName: 'id' })
  reserva: Reserva;

  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'autor_id', referencedColumnName: 'id' })
  autor: Usuario;

  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'destinatario_id', referencedColumnName: 'id' })
  destinatario: Usuario;

  @ManyToOne(() => Espacio, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'espacio_id', referencedColumnName: 'id' })
  espacio: Espacio | null;
}
