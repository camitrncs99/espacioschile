import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  OneToMany,
  OneToOne,
  Index,
} from 'typeorm';
import { UsuarioRol } from './user-role.entity';
import { Perfil } from './profile.entity';
import { VerificacionIdentidad } from './identity-verification.entity';
import { TokenRecuperacion } from './recovery-token.entity';

export enum AccountStatus {
  ACTIVA = 'ACTIVA',
  SUSPENDIDA = 'SUSPENDIDA',
}

export enum KycStatus {
  NO_VERIFICADO = 'NO_VERIFICADO',
  EN_VERIFICACION = 'EN_VERIFICACION',
  VERIFICADO = 'VERIFICADO',
  RECHAZADO = 'RECHAZADO',
  REVOCADA = 'REVOCADA',
}

@Entity({ name: 'usuarios' })
@Index('idx_usuarios_estado_cuenta', ['estadoCuenta'])
@Index('idx_usuarios_estado_verificacion', ['estadoVerificacion'])
export class Usuario {
  @PrimaryGeneratedColumn('uuid', { name: 'id_usuario' })
  id: string;

  @Column({ type: 'varchar', length: 12, unique: true })
  rut: string;

  @Column({ type: 'varchar', length: 100 })
  nombres: string;

  @Column({ type: 'varchar', length: 120 })
  apellidos: string;

  @Column({ type: 'varchar', length: 254, unique: true })
  email: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 255 })
  passwordHash: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  telefono: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  genero: string | null;

  @Column({ type: 'varchar', length: 80 })
  nacionalidad: string;

  @Column({ name: 'fecha_nacimiento', type: 'date' })
  fechaNacimiento: string;

  @Column({
    name: 'estado_cuenta',
    type: 'varchar',
    length: 20,
    default: AccountStatus.ACTIVA,
  })
  estadoCuenta: AccountStatus;

  @Column({
    name: 'estado_verificacion',
    type: 'varchar',
    length: 20,
    default: KycStatus.NO_VERIFICADO,
  })
  estadoVerificacion: KycStatus;

  @Column({ name: 'terminos_aceptados_en', type: 'timestamptz' })
  terminosAceptadosEn: Date;

  @CreateDateColumn({ name: 'fecha_registro', type: 'timestamptz' })
  fechaRegistro: Date;

  @OneToMany(() => UsuarioRol, (usuarioRol) => usuarioRol.usuario)
  usuarioRoles: UsuarioRol[];

  @OneToOne(() => Perfil, (perfil) => perfil.usuario)
  perfil: Perfil;

  @OneToMany(() => VerificacionIdentidad, (verificacion) => verificacion.usuario)
  verificaciones: VerificacionIdentidad[];

  @OneToMany(() => TokenRecuperacion, (token) => token.usuario)
  tokensRecuperacion: TokenRecuperacion[];
}

export { Usuario as User };
