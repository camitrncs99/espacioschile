import { Entity, PrimaryColumn, Column, OneToOne, JoinColumn } from 'typeorm';
import { Usuario } from './user.entity';

@Entity({ name: 'perfiles' })
export class Perfil {
  @PrimaryColumn({ name: 'usuario_id', type: 'uuid' })
  usuarioId: string;

  @Column({ type: 'text', nullable: true })
  descripcion: string | null;

  @Column({ name: 'foto_perfil_url', type: 'text', nullable: true })
  fotoPerfilUrl: string | null;

  @OneToOne(() => Usuario, (usuario) => usuario.perfil, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'usuario_id', referencedColumnName: 'id' })
  usuario: Usuario;
}
