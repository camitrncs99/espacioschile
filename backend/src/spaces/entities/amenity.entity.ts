import { Entity, PrimaryGeneratedColumn, Column, OneToMany } from 'typeorm';
import { EspacioAmenidad } from './space-amenity.entity';

@Entity({ name: 'amenidades' })
export class Amenidad {
  @PrimaryGeneratedColumn('uuid', { name: 'id_amenidad' })
  id: string;

  @Column({ type: 'varchar', length: 80, unique: true })
  nombre: string;

  @OneToMany(() => EspacioAmenidad, (ea) => ea.amenidad)
  espacioAmenidades: EspacioAmenidad[];
}
