import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTaxAccreditation1765000000004 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE acreditaciones_tributarias (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        usuario_id UUID NOT NULL REFERENCES usuarios(id_usuario),
        documento BYTEA NOT NULL CHECK (octet_length(documento) BETWEEN 1 AND 5242880),
        estado TEXT NOT NULL DEFAULT 'PENDIENTE_REVISION'
          CHECK (estado IN ('PENDIENTE_REVISION','APROBADA','RECHAZADA')),
        consulta_simulada TEXT NOT NULL DEFAULT 'REQUIERE_REVISION_MANUAL',
        fecha_solicitud TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        fecha_resolucion TIMESTAMPTZ,
        revisor_id UUID REFERENCES usuarios(id_usuario),
        motivo TEXT,
        CHECK (revisor_id IS NULL OR revisor_id <> usuario_id)
      );
      CREATE UNIQUE INDEX idx_acreditacion_abierta ON acreditaciones_tributarias(usuario_id)
        WHERE estado IN ('PENDIENTE_REVISION','APROBADA');
      ALTER TABLE acreditaciones_tributarias ENABLE ROW LEVEL SECURITY;
      REVOKE ALL ON acreditaciones_tributarias FROM PUBLIC;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
          REVOKE ALL ON acreditaciones_tributarias FROM anon;
        END IF;
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
          REVOKE ALL ON acreditaciones_tributarias FROM authenticated;
        END IF;
      END $$;
    `);
  }
  async down(): Promise<void> {
    throw new Error('No revertir automáticamente: contiene documentos y decisiones tributarias.');
  }
}
