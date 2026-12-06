import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Usuario } from './user.entity';

@Entity({ name: 'tokens_recuperacion' })
@Index('idx_tokens_recuperacion_usuario', ['usuarioId'])
@Index('idx_tokens_recuperacion_expira', ['expiraEn'])
export class TokenRecuperacion {
  @PrimaryGeneratedColumn('uuid', { name: 'id_token' })
  id: string;

  @Column({ name: 'usuario_id', type: 'uuid' })
  usuarioId: string;

  @Column({ name: 'token_hash', type: 'varchar', length: 255, unique: true })
  tokenHash: string;

  @Column({ name: 'expira_en', type: 'timestamptz' })
  expiraEn: Date;

  @Column({ name: 'usado_en', type: 'timestamptz', nullable: true })
  usadoEn: Date | null;

  @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' })
  creadoEn: Date;

  @ManyToOne(() => Usuario, (usuario) => usuario.tokensRecuperacion, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'usuario_id', referencedColumnName: 'id' })
  usuario: Usuario;
}
