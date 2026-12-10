import { AppDataSource } from './data-source';

const EXPECTED_TABLES = [
  'roles', 'usuarios', 'usuarios_roles', 'perfiles',
  'verificaciones_identidad', 'tokens_recuperacion', 'categorias',
  'tipos_espacio', 'amenidades', 'espacios', 'espacio_amenidades',
  'publicaciones', 'fotografias', 'disponibilidad_habitual',
  'bloqueos_excepcionales', 'solicitudes_arriendo', 'retenciones',
  'pagos', 'reservas', 'comprobantes', 'valoraciones', 'auditoria_acciones',
  'incidencias_soporte',
];

// IDs fijos de dev-test-data.seed.ts; nunca se eligen usuarios o espacios reales.
const fixture = {
  client: '11111111-1111-4111-8111-111111111103',
  space: '33333333-3333-4333-8333-333333333301',
  publication: '44444444-4444-4444-8444-444444444401',
  solicitud: '55555555-5555-4555-8555-555555555501',
  reserva: '88888888-8888-4888-8888-888888888801',
  valoracion: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01',
};

async function verifySchema() {
  if (process.env.DB_NAME !== 'espacioschile_mvp_test') {
    throw new Error('Verificacion permitida solo con DB_NAME=espacioschile_mvp_test');
  }
  await AppDataSource.initialize();
  const qr = AppDataSource.createQueryRunner();
  await qr.connect();

  try {
    const extensions = await qr.query(
      "SELECT extname FROM pg_extension WHERE extname IN ('uuid-ossp', 'postgis', 'btree_gist')",
    );
    if (extensions.length !== 3) throw new Error('Faltan extensiones requeridas');
    console.log('[OK] Extensiones requeridas');

    const tables = await qr.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
    );
    const existing = new Set(tables.map((t: { table_name: string }) => t.table_name));
    const missing = EXPECTED_TABLES.filter((t) => !existing.has(t));
    if (missing.length) throw new Error('Faltan tablas: ' + missing.join(', '));
    console.log('[OK] Las 23 tablas existen');

    const [catalogos] = await qr.query(`
      SELECT (SELECT count(*)::int FROM roles) AS roles,
        (SELECT count(*)::int FROM categorias) AS categorias,
        (SELECT count(*)::int FROM tipos_espacio) AS tipos,
        (SELECT count(*)::int FROM amenidades) AS amenidades
    `);
    if (catalogos.roles !== 3 || catalogos.categorias < 2 ||
        catalogos.tipos < 1 || catalogos.amenidades < 1) {
      throw new Error('Catalogos maestros incompletos');
    }
    console.log('[OK] Catalogos maestros', catalogos);

    await qr.startTransaction();
    const [ready] = await qr.query(`
      SELECT
        EXISTS (SELECT 1 FROM usuarios WHERE id_usuario = $1) AS cliente,
        EXISTS (SELECT 1 FROM espacios WHERE id_espacio = $2) AS espacio,
        EXISTS (SELECT 1 FROM publicaciones WHERE id_publicacion = $3 AND espacio_id = $2) AS publicacion,
        EXISTS (SELECT 1 FROM solicitudes_arriendo WHERE id_solicitud = $4) AS solicitud,
        EXISTS (SELECT 1 FROM pagos WHERE solicitud_id = $4 AND estado = 'APROBADO') AS pago,
        EXISTS (SELECT 1 FROM reservas WHERE id_reserva = $5 AND solicitud_id = $4) AS reserva,
        EXISTS (SELECT 1 FROM valoraciones WHERE id_valoracion = $6 AND reserva_id = $5) AS valoracion
    `, [fixture.client, fixture.space, fixture.publication, fixture.solicitud, fixture.reserva, fixture.valoracion]);
    if (!Object.values(ready).every(Boolean)) {
      throw new Error('Faltan datos ficticios. Ejecuta seed:dev en la base de pruebas primero.');
    }

    // Cada prueba negativa exige el SQLSTATE y el nombre exacto de la restriccion.
    // Un error de SQL, FK inesperada o ausencia de datos NO cuenta como exito.
    async function rejects(label: string, code: string, constraint: string, sql: string, params: unknown[] = []) {
      await qr.query('SAVEPOINT prueba_negativa');
      let failure: any;
      try {
        await qr.query(sql, params);
      } catch (err) {
        failure = err;
      } finally {
        await qr.query('ROLLBACK TO SAVEPOINT prueba_negativa');
        await qr.query('RELEASE SAVEPOINT prueba_negativa');
      }
      if (!failure) throw new Error('La operacion debio fallar: ' + label);
      if (failure.code !== code || failure.constraint !== constraint) {
        throw new Error(`Fallo inesperado en ${label}: ${failure.code} / ${failure.constraint} / ${failure.message}`);
      }
      console.log('[OK] ' + label + ' (' + code + ': ' + constraint + ')');
    }

    await rejects('Menor de edad', '23514', 'chk_usuarios_mayoria_edad', `
      INSERT INTO usuarios (rut, nombres, apellidos, email, password_hash, nacionalidad, fecha_nacimiento, terminos_aceptados_en)
      VALUES ('99999999-9', 'Menor', 'Prueba', 'menor@test.invalid', 'hash', 'Chilena', (CURRENT_DATE - INTERVAL '17 years')::date, now())
    `);
    await rejects('Modalidad FLEXIBLE', '23514', 'chk_publicaciones_modalidad',
      "UPDATE publicaciones SET modalidad = 'FLEXIBLE' WHERE id_publicacion = $1", [fixture.publication]);
    await rejects('Sexta fotografia', '23514', 'chk_fotografias_orden',
      "INSERT INTO fotografias (publicacion_id, archivo_url, orden) VALUES ($1, 'https://example.invalid/6.jpg', 6)", [fixture.publication]);
    await rejects('Rechazo KYC sin motivo', '23514', 'chk_verificaciones_motivo',
      "INSERT INTO verificaciones_identidad (usuario_id, estado, motivo_decision) VALUES ($1, 'RECHAZADO', ' ')", [fixture.client]);

    await qr.query("INSERT INTO verificaciones_identidad (usuario_id, estado) VALUES ($1, 'EN_VERIFICACION')", [fixture.client]);
    await rejects('Doble KYC pendiente', '23505', 'uq_kyc_en_revision_usuario',
      "INSERT INTO verificaciones_identidad (usuario_id, estado) VALUES ($1, 'EN_VERIFICACION')", [fixture.client]);

    await qr.query(
      'CREATE TEMP TABLE prueba_comision (LIKE reservas INCLUDING DEFAULTS INCLUDING CONSTRAINTS) ON COMMIT DROP'
    );

    const commissionInsert = `INSERT INTO prueba_comision
      (solicitud_id, pago_id, espacio_id, inicio, fin,
       importe_bruto, comision, importe_neto, direccion_acordada`;

    const commissionValues = `uuid_generate_v4(),
      uuid_generate_v4(), uuid_generate_v4(),
      '2027-01-01T10:00:00Z',
      '2027-01-01T12:00:00Z', 100000`;

    const [current] = await qr.query(
      `${commissionInsert}) VALUES
      (${commissionValues}, 15000, 85000, 'Prueba')
      RETURNING comision_porcentaje`
    );

    if (Number(current.comision_porcentaje) !== 15) {
      throw new Error('La comision predeterminada debe ser 15%');
    }

    console.log('[OK] Comision nueva al 15%');

    await qr.query(
      `${commissionInsert}, comision_porcentaje) VALUES
      (${commissionValues}, 10000, 90000, 'Prueba historica', 10)`
    );

    console.log('[OK] Comision historica al 10%');

    await rejects(
      'Comision incorrecta para una reserva nueva',
      '23514',
      'chk_reservas_comision',
      `${commissionInsert}) VALUES
      (${commissionValues}, 10000, 90000, 'Prueba invalida')`
    );
    await rejects('Doble pago aprobado', '23505', 'uq_pagos_solicitud_aprobado',
      "INSERT INTO pagos (solicitud_id, orden_compra, monto, estado) VALUES ($1, 'DEV-TEST-DUP', 550000, 'APROBADO')", [fixture.solicitud]);
    await qr.query(`INSERT INTO pagos (solicitud_id, orden_compra, monto, estado) VALUES
      ($1, 'DEV-TEST-REJ-1', 550000, 'RECHAZADO'),
      ($1, 'DEV-TEST-REJ-2', 550000, 'RECHAZADO')`, [fixture.solicitud]);
    console.log('[OK] Dos intentos rechazados permitidos');

    await rejects('Autoevaluacion', '23514', 'chk_valoraciones_autor_destinatario',
      'UPDATE valoraciones SET destinatario_id = autor_id WHERE id_valoracion = $1', [fixture.valoracion]);

    // Verificar FK, solapamiento y adyacencia con datos creados en la transaccion.
    await rejects('Foto con publicacion inexistente', '23503', 'fk_fotografias_publicacion',
      "INSERT INTO fotografias (publicacion_id, archivo_url, orden) VALUES ('00000000-0000-0000-0000-000000000000', 'https://example.invalid/1.jpg', 1)");

    async function solicitud(inicio: string, fin: string) {
      const [row] = await qr.query(`
        INSERT INTO solicitudes_arriendo (publicacion_id, cliente_id, inicio, fin, proposito, cantidad_unidades, importe_total, estado)
        VALUES ($1, $2, $3, $4, 'Prueba temporal de integridad', 2, 20000, 'APROBADA') RETURNING id_solicitud
      `, [fixture.publication, fixture.client, inicio, fin]);
      return row.id_solicitud;
    }
    const a = '2027-02-01T10:00:00Z', b = '2027-02-01T11:00:00Z';
    const c = '2027-02-01T12:00:00Z', d = '2027-02-01T13:00:00Z', e = '2027-02-01T14:00:00Z';
    const s1 = await solicitud(a, c), s2 = await solicitud(b, d), s3 = await solicitud(c, e);
    const holdSql = `INSERT INTO retenciones (solicitud_id, espacio_id, inicio, fin, vence_en, estado)
      VALUES ($1, $2, $3, $4, now() + INTERVAL '24 hours', 'VIGENTE')`;
    await qr.query(holdSql, [s1, fixture.space, a, c]);
    await rejects('Retenciones solapadas', '23P01', 'ex_retenciones_espacio_periodo', holdSql, [s2, fixture.space, b, d]);
    await qr.query(holdSql, [s3, fixture.space, c, e]);
    console.log('[OK] Retenciones adyacentes permitidas');

    console.log('Todas las validaciones de integridad finalizaron exitosamente.');
  } finally {
    try {
      if (qr.isTransactionActive) await qr.rollbackTransaction();
    } finally {
      await qr.release();
      await AppDataSource.destroy();
    }
  }
}

verifySchema().catch((err) => {
  console.error('Error en verificacion de esquema:', err);
  process.exitCode = 1;
});
