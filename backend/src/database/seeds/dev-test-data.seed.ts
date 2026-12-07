import * as bcrypt from 'bcrypt';
import { AppDataSource } from '../data-source';

/**
 * Datos de prueba FICTICIOS exclusivamente para validacion local del esquema.
 * Separados de los catalogos maestros (migracion SeedMasterCatalogs).
 */
async function runDevSeed() {
  if (process.env.DB_NAME !== 'espacioschile_mvp_test') {
    throw new Error('Seed permitido solo con DB_NAME=espacioschile_mvp_test');
  }
  await AppDataSource.initialize();
  const queryRunner = AppDataSource.createQueryRunner();
  await queryRunner.connect();
  await queryRunner.startTransaction();

  try {
    const devPasswordHash = await bcrypt.hash('DemoTest2026!', 10);

    const ids = {
      adminUser: '11111111-1111-4111-8111-111111111101',
      ownerUser: '11111111-1111-4111-8111-111111111102',
      clientUser: '11111111-1111-4111-8111-111111111103',
      kycOwner: '22222222-2222-4222-8222-222222222201',
      spaceClosed: '33333333-3333-4333-8333-333333333301',
      spaceOpen: '33333333-3333-4333-8333-333333333302',
      pubApproved: '44444444-4444-4444-8444-444444444401',
      pubPending: '44444444-4444-4444-8444-444444444402',
      solicitudDone: '55555555-5555-4555-8555-555555555501',
      retencionDone: '66666666-6666-4666-8666-666666666601',
      pagoDone: '77777777-7777-4777-8777-777777777701',
      reservaDone: '88888888-8888-4888-8888-888888888801',
      comprobanteDone: '99999999-9999-4999-8999-999999999901',
      valoracionDone: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01',
    };

    // 1. Usuarios ficticios (administrador, propietario verificado y cliente)
    await queryRunner.query(
      `
      INSERT INTO usuarios (
        id_usuario, rut, nombres, apellidos, email, password_hash,
        telefono, genero, nacionalidad, fecha_nacimiento,
        estado_cuenta, estado_verificacion, terminos_aceptados_en
      ) VALUES
        ($1, '11111111-1', 'Admin', 'Prueba', 'admin.prueba@espacioschile.test', $4, '+56900000001', 'prefiero-no-decir', 'Chilena', '1990-05-10', 'ACTIVA', 'VERIFICADO', now()),
        ($2, '22222222-2', 'Camila', 'Propietaria Demo', 'propietario.prueba@espacioschile.test', $4, '+56900000002', 'femenino', 'Chilena', '1994-03-15', 'ACTIVA', 'VERIFICADO', now()),
        ($3, '33333333-3', 'Sofía', 'Cliente Demo', 'cliente.prueba@espacioschile.test', $4, '+56900000003', 'femenino', 'Chilena', '1996-08-22', 'ACTIVA', 'NO_VERIFICADO', now())
      ON CONFLICT (id_usuario) DO NOTHING;
      `,
      [ids.adminUser, ids.ownerUser, ids.clientUser, devPasswordHash],
    );

    // 2. Roles de usuarios ficticios (el propietario conserva rol cliente + propietario)
    await queryRunner.query(
      `
      INSERT INTO usuarios_roles (usuario_id, rol_id)
      SELECT $1, id_rol FROM roles WHERE nombre = 'administrador'
      ON CONFLICT DO NOTHING;
      `,
      [ids.adminUser],
    );

    await queryRunner.query(
      `
      INSERT INTO usuarios_roles (usuario_id, rol_id)
      SELECT $1, id_rol FROM roles WHERE nombre IN ('cliente', 'propietario')
      ON CONFLICT DO NOTHING;
      `,
      [ids.ownerUser],
    );

    await queryRunner.query(
      `
      INSERT INTO usuarios_roles (usuario_id, rol_id)
      SELECT $1, id_rol FROM roles WHERE nombre = 'cliente'
      ON CONFLICT DO NOTHING;
      `,
      [ids.clientUser],
    );

    // 3. Perfiles publicos ficticios
    await queryRunner.query(
      `
      INSERT INTO perfiles (usuario_id, descripcion, foto_perfil_url)
      VALUES
        ($1, 'Propietaria ficticia de espacios ejecutivos y bodegas en Santiago.', NULL),
        ($2, 'Usuario cliente de prueba para validaciones de arriendo.', NULL)
      ON CONFLICT (usuario_id) DO NOTHING;
      `,
      [ids.ownerUser, ids.clientUser],
    );

    // 4. Verificacion KYC ficticia aprobada para el propietario
    await queryRunner.query(
      `
      INSERT INTO verificaciones_identidad (
        id_verificacion, usuario_id, revisor_id,
        doc_frente_key, doc_reverso_key, selfie_key,
        estado, fecha_resolucion
      ) VALUES (
        $1, $2, $3,
        'dev/kyc/owner-front.jpg', 'dev/kyc/owner-back.jpg', 'dev/kyc/owner-selfie.jpg',
        'VERIFICADO', now()
      )
      ON CONFLICT (id_verificacion) DO NOTHING;
      `,
      [ids.kycOwner, ids.ownerUser, ids.adminUser],
    );

    // 5. Espacios ficticios con georreferenciacion PostGIS (WGS84)
    // 5. Espacios ficticios con georreferenciacion PostGIS (WGS84)
    await queryRunner.query(
      `
      INSERT INTO espacios (
        id_espacio, propietario_id, tipo_id, region, comuna,
        direccion_privada, ubicacion, superficie_m2, capacidad
      )
      SELECT $1, $2, id_tipo,
            'Región Metropolitana', 'Quilicura',
            'Av. Américo Vespucio 1234 (Prueba)',
            ST_SetSRID(ST_MakePoint(-70.7314, -33.3646), 4326)::geography,
            85.00, 12
      FROM tipos_espacio
      WHERE nombre = 'Oficinas Privadas y Tradicionales'
      ON CONFLICT (id_espacio) DO NOTHING;
      `,
      [ids.spaceClosed, ids.ownerUser],
    );

    await queryRunner.query(
      `
      INSERT INTO espacios (
        id_espacio, propietario_id, tipo_id, region, comuna,
        direccion_privada, ubicacion, superficie_m2, capacidad
      )
      SELECT $1, $2, id_tipo,
            'Región Metropolitana', 'Las Condes',
            'Rosario Norte 555 (Prueba)',
            ST_SetSRID(ST_MakePoint(-70.5672, -33.4042), 4326)::geography,
            180.00, 80
      FROM tipos_espacio
      WHERE nombre = 'Azoteas (Rooftops)'
      ON CONFLICT (id_espacio) DO NOTHING;
      `,
      [ids.spaceOpen, ids.ownerUser],
    );  
    // 6. Amenidades asociadas a espacios ficticios
    await queryRunner.query(
      `
      INSERT INTO espacio_amenidades (espacio_id, amenidad_id)
      SELECT $1, id_amenidad FROM amenidades WHERE nombre IN ('Wifi de Alta Velocidad', 'Seguridad 24/7', 'Estacionamiento')
      ON CONFLICT DO NOTHING;
      `,
      [ids.spaceClosed],
    );

    // 7. Publicaciones (1 aprobada y 1 pendiente de revision)
    await queryRunner.query(
      `
      INSERT INTO publicaciones (
        id_publicacion, espacio_id, revisor_id, titulo, descripcion,
        modalidad, precio_unitario, condiciones, estado, fecha_revision
      ) VALUES
        (
          $1, $2, $3,
          'Oficina Ejecutiva Quilicura (Prueba)',
          'Espacio ficticio de oficina privada equipado para equipos administrativos en parque empresarial.',
          'MES', 550000.00, 'Uso exclusivo de lunes a viernes.', 'APROBADA', now()
        ),
        (
          $4, $5, NULL,
          'Rooftop Panorámico Las Condes (Prueba)',
          'Espacio ficticio en azotea para validacion de flujo de moderacion administrativa.',
          'DIA', 380000.00, 'Sin música amplificada después de las 22:00.', 'PENDIENTE_REVISION', NULL
        )
      ON CONFLICT (id_publicacion) DO NOTHING;
      `,
      [ids.pubApproved, ids.spaceClosed, ids.adminUser, ids.pubPending, ids.spaceOpen],
    );

    // 8. Fotografias ficticias (orden 1..5)
    await queryRunner.query(
      `
      INSERT INTO fotografias (publicacion_id, archivo_url, orden)
      VALUES
        ($1, 'https://example.invalid/dev/oficina-1.jpg', 1),
        ($1, 'https://example.invalid/dev/oficina-2.jpg', 2),
        ($2, 'https://example.invalid/dev/rooftop-1.jpg', 1)
      ON CONFLICT (publicacion_id, orden) DO NOTHING;
      `,
      [ids.pubApproved, ids.pubPending],
    );

    // 9. Disponibilidad habitual y bloqueo excepcional ficticio
    await queryRunner.query(
      `
      INSERT INTO disponibilidad_habitual (espacio_id, dia_semana, hora_inicio, hora_fin)
      SELECT $1, d.dia, '08:00'::time, '19:00'::time
      FROM generate_series(1, 5) AS d(dia)
      WHERE NOT EXISTS (
        SELECT 1 FROM disponibilidad_habitual
        WHERE espacio_id = $1 AND dia_semana = d.dia
          AND hora_inicio = '08:00' AND hora_fin = '19:00'
      );
      `,
      [ids.spaceClosed],
    );

    await queryRunner.query(
      `
      INSERT INTO bloqueos_excepcionales (espacio_id, inicio, fin, motivo)
      SELECT $1, '2026-12-25T00:00:00Z', '2026-12-26T00:00:00Z', 'Feriado de prueba'
      WHERE NOT EXISTS (
        SELECT 1 FROM bloqueos_excepcionales WHERE espacio_id = $1 AND inicio = '2026-12-25T00:00:00Z'
      );
      `,
      [ids.spaceClosed],
    );

    // 10. Flujo completo ficticio: solicitud -> retencion -> pago -> reserva finalizada -> comprobante -> valoracion -> auditoria
    await queryRunner.query(
      `
      INSERT INTO solicitudes_arriendo (
        id_solicitud, publicacion_id, cliente_id, inicio, fin, proposito,
        cantidad_unidades, importe_total, estado, fecha_decision, requiere_verificacion, kyc_etapa
      ) VALUES (
        $1, $2, $3, '2026-11-01T09:00:00Z', '2026-12-01T09:00:00Z',
        'Operación administrativa temporal de prueba',
        1, 550000.00, 'APROBADA', '2026-10-25T12:00:00Z', FALSE, 'NO_REQUERIDA'
      )
      ON CONFLICT (id_solicitud) DO NOTHING;
      `,
      [ids.solicitudDone, ids.pubApproved, ids.clientUser],
    );

    await queryRunner.query(
      `
      INSERT INTO retenciones (
        id_retencion, solicitud_id, espacio_id, inicio, fin, vence_en, creada_en, estado
      ) VALUES (
        $1, $2, $3, '2026-11-01T09:00:00Z', '2026-12-01T09:00:00Z',
        '2026-10-26T12:00:00Z', '2026-10-25T12:00:00Z', 'CONVERTIDA_RESERVA'
      )
      ON CONFLICT (id_retencion) DO NOTHING;
      `,
      [ids.retencionDone, ids.solicitudDone, ids.spaceClosed],
    );

    await queryRunner.query(
      `
      INSERT INTO pagos (
        id_pago, solicitud_id, orden_compra, token_webpay, monto, estado, codigo_autorizacion, fecha_resultado
      ) VALUES (
        $1, $2, 'DEV-BO-2026-0001', 'dev_tbk_token_0001', 550000.00, 'APROBADO', '123456', '2026-10-25T13:00:00Z'
      )
      ON CONFLICT (id_pago) DO NOTHING;
      `,
      [ids.pagoDone, ids.solicitudDone],
    );

    await queryRunner.query(
      `
      INSERT INTO reservas (
        id_reserva, solicitud_id, pago_id, espacio_id, inicio, fin,
        importe_bruto, comision, importe_neto, condiciones_pactadas, direccion_acordada, estado
      ) VALUES (
        $1, $2, $3, $4, '2026-11-01T09:00:00Z', '2026-12-01T09:00:00Z',
        550000.00, 55000.00, 495000.00, 'Uso exclusivo de lunes a viernes.',
        'Av. Américo Vespucio 1234 (Prueba)', 'FINALIZADA'
      )
      ON CONFLICT (id_reserva) DO NOTHING;
      `,
      [ids.reservaDone, ids.solicitudDone, ids.pagoDone, ids.spaceClosed],
    );

    await queryRunner.query(
      `
      INSERT INTO comprobantes (
        id_comprobante, reserva_id, pago_id, folio, archivo_url, leyenda_prueba
      ) VALUES (
        $1, $2, $3, 'DEV-FOL-0001', NULL,
        'COMPROBANTE DE PRUEBA: Operación simulada en ambiente de integración Webpay Plus sin validez tributaria.'
      )
      ON CONFLICT (id_comprobante) DO NOTHING;
      `,
      [ids.comprobanteDone, ids.reservaDone, ids.pagoDone],
    );

    await queryRunner.query(
      `
      INSERT INTO valoraciones (
        id_valoracion, reserva_id, autor_id, destinatario_id, espacio_id, puntuacion, comentario, visible
      ) VALUES (
        $1, $2, $3, $4, $5, 5, 'Excelente oficina de prueba para validar reputación.', TRUE
      )
      ON CONFLICT (id_valoracion) DO NOTHING;
      `,
      [ids.valoracionDone, ids.reservaDone, ids.clientUser, ids.ownerUser, ids.spaceClosed],
    );

    await queryRunner.query(
      `
      INSERT INTO auditoria_acciones (
        id_evento, actor_id, entidad, identificador_objeto, accion, detalle
      ) VALUES (
        'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01', $1, 'publicaciones', $2, 'APROBAR_PUBLICACION', '{"origen": "dev-test-data.seed", "estado_nuevo": "APROBADA"}'::jsonb
      ) ON CONFLICT (id_evento) DO NOTHING;
      `,
      [ids.adminUser, ids.pubApproved],
    );

    await queryRunner.commitTransaction();
    console.log('Seed de datos de prueba ficticios completado correctamente.');
  } catch (error) {
    await queryRunner.rollbackTransaction();
    console.error('Error al ejecutar seed ficticio:', error);
    process.exitCode = 1;
  } finally {
    await queryRunner.release();
    await AppDataSource.destroy();
  }
}

runDevSeed().catch((error) => {
  console.error('Error al inicializar seed ficticio:', error);
  process.exitCode = 1;
});
