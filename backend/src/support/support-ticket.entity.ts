import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('incidencias_soporte')
export class SupportTicket {
  @PrimaryGeneratedColumn('uuid', { name: 'id_incidencia' })
  id: string;

  @Column({ type: 'integer', unique: true, generated: 'increment' })
  numero: number;

  @Column({ type: 'uuid', name: 'usuario_id' })
  usuarioId: string;

  @Column({ type: 'varchar', length: 120 })
  asunto: string;

  @Column({ type: 'text' })
  mensaje: string;

  @Column({ type: 'varchar', length: 15, default: 'ABIERTA' })
  estado: string;

  @CreateDateColumn({ name: 'creada_en', type: 'timestamptz' })
  creadaEn: Date;

  @Column({ name: 'actualizada_en', type: 'timestamptz', default: () => 'now()' })
  actualizadaEn: Date;
}
