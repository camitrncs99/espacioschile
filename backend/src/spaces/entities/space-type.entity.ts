import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Unique,
} from 'typeorm';
import { Categoria } from './category.entity';
import { Espacio } from './space.entity';

@Entity({ name: 'tipos_espacio' })
@Unique('uq_tipos_espacio_categoria_nombre', ['categoriaId', 'nombre'])
export class TipoEspacio {
  @PrimaryGeneratedColumn('uuid', { name: 'id_tipo' })
  id: string;

  @Column({ name: 'categoria_id', type: 'uuid' })
  categoriaId: string;

  @Column({ type: 'varchar', length: 80 })
  nombre: string;

  @ManyToOne(() => Categoria, (categoria) => categoria.tiposEspacio, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'categoria_id', referencedColumnName: 'id' })
  categoria: Categoria;

  @OneToMany(() => Espacio, (espacio) => espacio.tipo)
  espacios: Espacio[];
}
