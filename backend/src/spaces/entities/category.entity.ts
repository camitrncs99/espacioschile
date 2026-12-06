import { Entity, PrimaryGeneratedColumn, Column, OneToMany } from 'typeorm';
import { TipoEspacio } from './space-type.entity';

@Entity({ name: 'categorias' })
export class Categoria {
  @PrimaryGeneratedColumn('uuid', { name: 'id_categoria' })
  id: string;

  @Column({ type: 'varchar', length: 60, unique: true })
  nombre: string;

  @OneToMany(() => TipoEspacio, (tipo) => tipo.categoria)
  tiposEspacio: TipoEspacio[];
}
