import { MigrationInterface, QueryRunner } from 'typeorm';

export class UpdateCommissionTo151765000000003 implements MigrationInterface {
  name = 'UpdateCommissionTo151765000000003';

  async up(queryRunner: QueryRunner): Promise<void> {
    // Las reservas existentes conservan el porcentaje y los importes históricos.
    await queryRunner.query(`
      ALTER TABLE reservas
        ADD COLUMN comision_porcentaje SMALLINT NOT NULL DEFAULT 10;

      ALTER TABLE reservas
        DROP CONSTRAINT chk_reservas_comision;

      ALTER TABLE reservas
        ADD CONSTRAINT chk_reservas_comision_porcentaje
          CHECK (comision_porcentaje IN (10, 15)),
        ADD CONSTRAINT chk_reservas_comision
          CHECK (comision = ROUND(importe_bruto * comision_porcentaje / 100.0, 2));

      ALTER TABLE reservas
        ALTER COLUMN comision_porcentaje SET DEFAULT 15;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // No se revierte ni recalcula el importe de ninguna reserva al 15 %.
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM reservas WHERE comision_porcentaje <> 10) THEN
          RAISE EXCEPTION 'No se puede revertir: existen reservas con una comisión distinta del 10%%.';
        END IF;
      END;
      $$;

      ALTER TABLE reservas
        DROP CONSTRAINT chk_reservas_comision,
        DROP CONSTRAINT chk_reservas_comision_porcentaje;

      ALTER TABLE reservas
        ADD CONSTRAINT chk_reservas_comision
          CHECK (comision = ROUND(importe_bruto * 0.10, 2));

      ALTER TABLE reservas
        DROP COLUMN comision_porcentaje;
    `);
  }
}
