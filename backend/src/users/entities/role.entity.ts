import { Entity, PrimaryGeneratedColumn, Column, OneToMany } from 'typeorm';
import { UsuarioRol } from './user-role.entity';

export enum RoleName {
  CLIENTE = 'cliente',
  PROPIETARIO = 'propietario',
  ADMINISTRADOR = 'administrador',
}

@Entity({ name: 'roles' })
export class Rol {
  @PrimaryGeneratedColumn('uuid', { name: 'id_rol' })
  id: string;

  @Column({ type: 'varchar', length: 30, unique: true })
  nombre: RoleName;

  @Column({ type: 'text', nullable: true })
  descripcion: string | null;

  @OneToMany(() => UsuarioRol, (usuarioRol) => usuarioRol.rol)
  usuarioRoles: UsuarioRol[];
}
