import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Unique,
} from 'typeorm';
import { Publicacion } from './publication.entity';

@Entity({ name: 'fotografias' })
@Unique('uq_fotografias_publicacion_orden', ['publicacionId', 'orden'])
export class Fotografia {
  @PrimaryGeneratedColumn('uuid', { name: 'id_fotografia' })
  id: string;

  @Column({ name: 'publicacion_id', type: 'uuid' })
  publicacionId: string;

  @Column({ name: 'archivo_url', type: 'text' })
  archivoUrl: string;

  @Column({ type: 'smallint' })
  orden: number;

  @ManyToOne(() => Publicacion, (publicacion) => publicacion.fotografias, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'publicacion_id', referencedColumnName: 'id' })
  publicacion: Publicacion;
}

export { Fotografia as SpaceImage };
