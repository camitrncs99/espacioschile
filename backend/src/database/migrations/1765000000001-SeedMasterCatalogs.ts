import { MigrationInterface, QueryRunner } from 'typeorm';

export class SeedMasterCatalogs1765000000001 implements MigrationInterface {
  name = 'SeedMasterCatalogs1765000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Roles maestros del sistema RBAC
    await queryRunner.query(`
      INSERT INTO roles (nombre, descripcion)
      VALUES
        ('cliente', 'Usuario arrendatario que explora espacios, solicita arriendos y realiza pagos de prueba.'),
        ('propietario', 'Usuario con identidad verificada habilitado para publicar espacios y gestionar reservas.'),
        ('administrador', 'Cuenta interna encargada de verificar identidades KYC, moderar publicaciones y supervisar operaciones.')
      ON CONFLICT (nombre) DO NOTHING;
    `);

    // 2. Categorias estructurales del catalogo
    await queryRunner.query(`
      INSERT INTO categorias (nombre)
      VALUES
        ('Espacios Cerrados'),
        ('Espacios Abiertos')
      ON CONFLICT (nombre) DO NOTHING;
    `);

    // 3. Tipos de espacio por categoria (alineados con el catalogo de publicacion)
    await queryRunner.query(`
      INSERT INTO tipos_espacio (categoria_id, nombre)
      SELECT c.id_categoria, t.nombre
      FROM categorias c
      CROSS JOIN (
        VALUES
          ('Oficinas Privadas y Tradicionales'),
          ('Puestos de Cowork / Escritorios Dedicados'),
          ('Salas de Reuniones y Directorios'),
          ('Salones de Eventos / Banquetes'),
          ('Auditorios y Centros de Convenciones'),
          ('Pabellones Feriales / Exposcenters'),
          ('Estudios de Grabación, Fotografía y Streaming'),
          ('Locales Comerciales y Tiendas Pop-Up'),
          ('Bodegas y Centros de Almacenamiento'),
          ('Salas de Capacitación / Workshops')
      ) AS t(nombre)
      WHERE c.nombre = 'Espacios Cerrados'
      ON CONFLICT (categoria_id, nombre) DO NOTHING;
    `);

    await queryRunner.query(`
      INSERT INTO tipos_espacio (categoria_id, nombre)
      SELECT c.id_categoria, t.nombre
      FROM categorias c
      CROSS JOIN (
        VALUES
          ('Terrazas'),
          ('Jardines y Parques Privados'),
          ('Quinchos y Patios con Parrilla'),
          ('Pistas / Áreas Libres Feriales'),
          ('Centros de Eventos Campestres / Parcelas'),
          ('Playas Privadas o Concesionadas'),
          ('Azoteas (Rooftops)')
      ) AS t(nombre)
      WHERE c.nombre = 'Espacios Abiertos'
      ON CONFLICT (categoria_id, nombre) DO NOTHING;
    `);

    // 4. Amenidades maestras
    await queryRunner.query(`
      INSERT INTO amenidades (nombre)
      VALUES
        ('Wifi de Alta Velocidad'),
        ('Climatización Integral'),
        ('Seguridad 24/7'),
        ('Estacionamiento'),
        ('Accesibilidad Universal'),
        ('Ascensores Modernos'),
        ('Sala de Reuniones'),
        ('Generador Eléctrico')
      ON CONFLICT (nombre) DO NOTHING;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM amenidades WHERE nombre IN (
        'Wifi de Alta Velocidad',
        'Climatización Integral',
        'Seguridad 24/7',
        'Estacionamiento',
        'Accesibilidad Universal',
        'Ascensores Modernos',
        'Sala de Reuniones',
        'Generador Eléctrico'
      );
    `);

    await queryRunner.query(`
      DELETE FROM tipos_espacio
      WHERE categoria_id IN (
        SELECT id_categoria FROM categorias WHERE nombre IN ('Espacios Cerrados', 'Espacios Abiertos')
      );
    `);

    await queryRunner.query(`
      DELETE FROM categorias WHERE nombre IN ('Espacios Cerrados', 'Espacios Abiertos');
    `);

    await queryRunner.query(`
      DELETE FROM roles WHERE nombre IN ('cliente', 'propietario', 'administrador');
    `);
  }
}
