import { Entity, PrimaryColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Espacio } from './space.entity';
import { Amenidad } from './amenity.entity';

@Entity({ name: 'espacio_amenidades' })
export class EspacioAmenidad {
  @PrimaryColumn({ name: 'espacio_id', type: 'uuid' })
  espacioId: string;

  @PrimaryColumn({ name: 'amenidad_id', type: 'uuid' })
  amenidadId: string;

  @ManyToOne(() => Espacio, (espacio) => espacio.espacioAmenidades, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'espacio_id', referencedColumnName: 'id' })
  espacio: Espacio;

  @ManyToOne(() => Amenidad, (amenidad) => amenidad.espacioAmenidades, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'amenidad_id', referencedColumnName: 'id' })
  amenidad: Amenidad;
}

export { EspacioAmenidad as SpaceAmenity };
