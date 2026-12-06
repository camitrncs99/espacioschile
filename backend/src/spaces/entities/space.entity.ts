import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  OneToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Point } from 'geojson';
import { Usuario } from '../../users/entities/user.entity';
import { TipoEspacio } from './space-type.entity';
import { EspacioAmenidad } from './space-amenity.entity';
import { Publicacion } from './publication.entity';
import { DisponibilidadHabitual } from './habitual-availability.entity';
import { BloqueoExcepcional } from './exceptional-block.entity';

@Entity({ name: 'espacios' })
@Index('idx_espacios_ubicacion_gist', ['ubicacion'], { spatial: true })
@Index('idx_espacios_propietario', ['propietarioId'])
@Index('idx_espacios_tipo', ['tipoId'])
@Index('idx_espacios_region_comuna', ['region', 'comuna'])
export class Espacio {
  @PrimaryGeneratedColumn('uuid', { name: 'id_espacio' })
  id: string;

  @Column({ name: 'propietario_id', type: 'uuid' })
  propietarioId: string;

  @Column({ name: 'tipo_id', type: 'uuid' })
  tipoId: string;

  @Column({ type: 'varchar', length: 80 })
  region: string;

  @Column({ type: 'varchar', length: 80 })
  comuna: string;

  @Column({ name: 'direccion_privada', type: 'text' })
  direccionPrivada: string;

  @Column({
    type: 'geography',
    spatialFeatureType: 'Point',
    srid: 4326,
  })
  ubicacion: Point;

  @Column({
    name: 'superficie_m2',
    type: 'numeric',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  superficieM2: number | null;

  @Column({ type: 'integer', nullable: true })
  capacidad: number | null;

  @ManyToOne(() => Usuario, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'propietario_id', referencedColumnName: 'id' })
  propietario: Usuario;

  @ManyToOne(() => TipoEspacio, (tipo) => tipo.espacios, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'tipo_id', referencedColumnName: 'id' })
  tipo: TipoEspacio;

  @OneToMany(() => EspacioAmenidad, (ea) => ea.espacio, { cascade: true })
  espacioAmenidades: EspacioAmenidad[];

  @OneToOne(() => Publicacion, (publicacion) => publicacion.espacio)
  publicacion: Publicacion;

  @OneToMany(() => DisponibilidadHabitual, (disp) => disp.espacio)
  disponibilidadesHabituales: DisponibilidadHabitual[];

  @OneToMany(() => BloqueoExcepcional, (bloqueo) => bloqueo.espacio)
  bloqueosExcepcionales: BloqueoExcepcional[];
}

export { Espacio as Space };
