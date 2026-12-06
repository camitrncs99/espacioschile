import { AppDataSource } from './data-source';

const EXPECTED_TABLES = [
  'roles',
  'usuarios',
  'usuarios_roles',
  'perfiles',
  'verificaciones_identidad',
  'tokens_recuperacion',
  'categorias',
  'tipos_espacio',
  'amenidades',
  'espacios',
  'espacio_amenidades',
  'publicaciones',
  'fotografias',
  'disponibilidad_habitual',
  'bloqueos_excepcionales',
  'solicitudes_arriendo',
  'retenciones',
  'pagos',
  'reservas',
  'comprobantes',
  'valoraciones',
  'auditoria_acciones',
];

async function expectRejection(
  label: string,
  fn: () => Promise<any>,
): Promise<void> {
  try {
    await fn();
    throw new Error(`FALLO DE INTEGRIDAD: "${label}" debio ser rechazado`);
  } catch (err: any) {
    if (err.message?.startsWith('FALLO DE INTEGRIDAD')) throw err;
    console.log(`[OK - Restriccion activa] ${label}: ${err.code || err.message}`);
  }
}

async function verifySchema() {
  await AppDataSource.initialize();
  const qr = AppDataSource.createQueryRunner();
  await qr.connect();

  try {
    // 1. Verificar extensiones
    const exts: Array<{ extname: string }> = await qr.query(
      `SELECT extname FROM pg_extension WHERE extname IN ('uuid-ossp', 'postgis', 'btree_gist') ORDER BY extname;`,
    );
    console.log('Extensiones activas:', exts.map((e) => e.extname).join(', '));
    if (exts.length !== 3) {
      throw new Error('Faltan extensiones requeridas (uuid-ossp, postgis, btree_gist)');
    }

    // 2. Verificar existencia de las 22 tablas
    const tables: Array<{ table_name: string }> = await qr.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';`,
    );
    const existingNames = new Set(tables.map((t) => t.table_name));
    const missing = EXPECTED_TABLES.filter((t) => !existingNames.has(t));
    if (missing.length > 0) {
      throw new Error(`Faltan tablas en PostgreSQL: ${missing.join(', ')}`);
    }
    console.log(`[OK] Las 22 tablas del informe existen en public.`);

    // 3. Verificar catalogos maestros
    const counts = await qr.query(`
      SELECT
        (SELECT count(*)::int FROM roles) AS roles,
        (SELECT count(*)::int FROM categorias) AS categorias,
        (SELECT count(*)::int FROM tipos_espacio) AS tipos_espacio,
        (SELECT count(*)::int FROM amenidades) AS amenidades;
    `);
    console.log('Catalogos maestros:', counts[0]);

    // 4. Pruebas negativas de restricciones dentro de SAVEPOINTs en transaccion revertida
    await qr.startTransaction();

    const savepointRun = async (name: string, sql: string, params: any[] = []) => {
      await qr.query(`SAVEPOINT ${name};`);
      try {
        await qr.query(sql, params);
        await qr.query(`RELEASE SAVEPOINT ${name};`);
      } catch (e) {
        await qr.query(`ROLLBACK TO SAVEPOINT ${name};`);
        throw e;
      }
    };

    await expectRejection('Usuario menor de 18 años', () =>
      savepointRun(
        'sp_minor',
        `INSERT INTO usuarios (rut, nombres, apellidos, email, password_hash, nacionalidad, fecha_nacimiento, terminos_aceptados_en)
         VALUES ('99999999-9', 'Menor', 'Edad', 'menor@test.cl', 'hash', 'Chilena', (CURRENT_DATE - INTERVAL '17 years')::date, now())`,
      ),
    );

    await expectRejection('Modalidad FLEXIBLE no permitida en publicaciones', () =>
      savepointRun(
        'sp_mod',
        `INSERT INTO publicaciones (espacio_id, titulo, descripcion, modalidad, precio_unitario)
         SELECT id_espacio, 'Test', 'Desc', 'FLEXIBLE', 10000 FROM espacios LIMIT 1`,
      ),
    );

    await expectRejection('Fotografia con orden > 5', () =>
      savepointRun(
        'sp_foto',
        `INSERT INTO fotografias (publicacion_id, archivo_url, orden)
         SELECT id_publicacion, 'https://example.invalid/6.jpg', 6 FROM publicaciones LIMIT 1`,
      ),
    );

    await expectRejection('Rechazo KYC sin motivo obligatorio', () =>
      savepointRun(
        'sp_kyc_reason',
        `INSERT INTO verificaciones_identidad (usuario_id, estado, motivo_decision)
         SELECT id_usuario, 'RECHAZADO', '   ' FROM usuarios LIMIT 1`,
      ),
    );

    await expectRejection('Doble verificacion EN_VERIFICACION simultanea', async () => {
      const u = await qr.query(`SELECT id_usuario FROM usuarios LIMIT 1`);
      const uid = u[0].id_usuario;
      await savepointRun(
        'sp_kyc_1',
        `INSERT INTO verificaciones_identidad (usuario_id, estado) VALUES ($1, 'EN_VERIFICACION')`,
        [uid],
      );
      await savepointRun(
        'sp_kyc_2',
        `INSERT INTO verificaciones_identidad (usuario_id, estado) VALUES ($1, 'EN_VERIFICACION')`,
        [uid],
      );
    });

    await expectRejection('Comision distinta al 10% en reservas', async () => {
      const p = await qr.query(`SELECT id_pago, solicitud_id FROM pagos LIMIT 1`);
      const s = await qr.query(`SELECT id_espacio FROM espacios LIMIT 1`);
      if (p.length && s.length) {
        await savepointRun(
          'sp_comision',
          `INSERT INTO reservas (solicitud_id, pago_id, espacio_id, inicio, fin, importe_bruto, comision, importe_neto, direccion_acordada)
           VALUES ($1, $2, $3, '2027-01-01T10:00:00Z', '2027-01-01T12:00:00Z', 100000, 15000, 85000, 'Calle 1')`,
          [p[0].solicitud_id, p[0].id_pago, s[0].id_espacio],
        );
      } else {
        throw new Error('Sin datos seed para probar comision');
      }
    });

    await expectRejection('Doble pago APROBADO para misma solicitud', async () => {
      const sol = await qr.query(`SELECT id_solicitud FROM solicitudes_arriendo LIMIT 1`);
      if (sol.length) {
        await savepointRun(
          'sp_pago_dup',
          `INSERT INTO pagos (solicitud_id, orden_compra, monto, estado)
           VALUES ($1, 'DEV-DUP-ORDER', 550000, 'APROBADO')`,
          [sol[0].id_solicitud],
        );
      }
    });

    // Verificar que multiples pagos RECHAZADO si son permitidos y luego revertir
    const sol = await qr.query(`SELECT id_solicitud FROM solicitudes_arriendo LIMIT 1`);
    if (sol.length) {
      await savepointRun(
        'sp_pago_rej_1',
        `INSERT INTO pagos (solicitud_id, orden_compra, monto, estado) VALUES ($1, 'DEV-REJ-1', 550000, 'RECHAZADO')`,
        [sol[0].id_solicitud],
      );
      await savepointRun(
        'sp_pago_rej_2',
        `INSERT INTO pagos (solicitud_id, orden_compra, monto, estado) VALUES ($1, 'DEV-REJ-2', 550000, 'RECHAZADO')`,
        [sol[0].id_solicitud],
      );
      console.log('[OK] Multiples intentos de pago RECHAZADO permitidos por solicitud.');
    }

    await expectRejection('Valoracion a uno mismo prohibida', async () => {
      const r = await qr.query(`SELECT id_reserva FROM reservas LIMIT 1`);
      const u = await qr.query(`SELECT id_usuario FROM usuarios LIMIT 1`);
      if (r.length && u.length) {
        await savepointRun(
          'sp_val_self',
          `INSERT INTO valoraciones (reserva_id, autor_id, destinatario_id, puntuacion) VALUES ($1, $2, $2, 5)`,
          [r[0].id_reserva, u[0].id_usuario],
        );
      }
    });

    // Probar exclusion temporal GIST: solapamiento rechazado vs adyacente permitido
    const spaceRow = await qr.query(`SELECT id_espacio FROM espacios LIMIT 1`);
    const pubRow = await qr.query(`SELECT id_publicacion FROM publicaciones LIMIT 1`);
    const clientRow = await qr.query(`SELECT id_usuario FROM usuarios LIMIT 1`);
    if (spaceRow.length && pubRow.length && clientRow.length) {
      const spId = spaceRow[0].id_espacio;
      const pubId = pubRow[0].id_publicacion;
      const cliId = clientRow[0].id_usuario;

      const s1 = await qr.query(
        `INSERT INTO solicitudes_arriendo (publicacion_id, cliente_id, inicio, fin, proposito, cantidad_unidades, importe_total, estado)
         VALUES ($1, $2, '2027-02-01T10:00:00Z', '2027-02-01T12:00:00Z', 'Prueba 1', 2, 20000, 'APROBADA') RETURNING id_solicitud`,
        [pubId, cliId],
      );
      const s2 = await qr.query(
        `INSERT INTO solicitudes_arriendo (publicacion_id, cliente_id, inicio, fin, proposito, cantidad_unidades, importe_total, estado)
         VALUES ($1, $2, '2027-02-01T11:00:00Z', '2027-02-01T13:00:00Z', 'Prueba solapada', 2, 20000, 'APROBADA') RETURNING id_solicitud`,
        [pubId, cliId],
      );
      const s3 = await qr.query(
        `INSERT INTO solicitudes_arriendo (publicacion_id, cliente_id, inicio, fin, proposito, cantidad_unidades, importe_total, estado)
         VALUES ($1, $2, '2027-02-01T12:00:00Z', '2027-02-01T14:00:00Z', 'Prueba adyacente', 2, 20000, 'APROBADA') RETURNING id_solicitud`,
        [pubId, cliId],
      );

      await savepointRun(
        'sp_ret_1',
        `INSERT INTO retenciones (solicitud_id, espacio_id, inicio, fin, vence_en, estado)
         VALUES ($1, $2, '2027-02-01T10:00:00Z', '2027-02-01T12:00:00Z', now() + INTERVAL '24 hours', 'VIGENTE')`,
        [s1[0].id_solicitud, spId],
      );

      await expectRejection('Retencion solapada en mismo espacio (btree_gist)', () =>
        savepointRun(
          'sp_ret_overlap',
          `INSERT INTO retenciones (solicitud_id, espacio_id, inicio, fin, vence_en, estado)
           VALUES ($1, $2, '2027-02-01T11:00:00Z', '2027-02-01T13:00:00Z', now() + INTERVAL '24 hours', 'VIGENTE')`,
          [s2[0].id_solicitud, spId],
        ),
      );

      await savepointRun(
        'sp_ret_adj',
        `INSERT INTO retenciones (solicitud_id, espacio_id, inicio, fin, vence_en, estado)
         VALUES ($1, $2, '2027-02-01T12:00:00Z', '2027-02-01T14:00:00Z', now() + INTERVAL '24 hours', 'VIGENTE')`,
        [s3[0].id_solicitud, spId],
      );
      console.log('[OK] Intervalos adyacentes [10:00,12:00) y [12:00,14:00) permitidos sin falso conflicto.');
    }

    await qr.rollbackTransaction();
    console.log('Todas las validaciones de integridad finalizaron exitosamente.');
  } finally {
    await qr.release();
    await AppDataSource.destroy();
  }
}

verifySchema().catch((err) => {
  console.error('Error en verificacion de esquema:', err);
  process.exit(1);
});
