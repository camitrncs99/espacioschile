import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSupportTickets1765000000002 implements MigrationInterface {
  name = 'AddSupportTickets1765000000002';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS incidencias_soporte (
        id_incidencia UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        numero SERIAL NOT NULL UNIQUE,
        usuario_id UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
        asunto VARCHAR(120) NOT NULL CHECK (length(trim(asunto)) BETWEEN 5 AND 120),
        mensaje TEXT NOT NULL CHECK (length(trim(mensaje)) BETWEEN 10 AND 3000),
        estado VARCHAR(15) NOT NULL DEFAULT 'ABIERTA' CHECK (estado IN ('ABIERTA','EN_REVISION','RESUELTA')),
        creada_en TIMESTAMPTZ NOT NULL DEFAULT now(),
        actualizada_en TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_incidencias_usuario ON incidencias_soporte(usuario_id);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE incidencias_soporte');
  }
}
