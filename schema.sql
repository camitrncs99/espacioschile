-- =============================================================================
-- ESPACIOS CHILE - ESQUEMA FISICO ALINEADO CON EL INFORME (22 TABLAS)
-- Motor: PostgreSQL 16 + PostGIS 3.4 + btree_gist + uuid-ossp
-- Nota: Este script define estructura y catalogos maestros base.
--       Los datos de prueba ficticios estan separados en backend/src/database/seeds/
-- =============================================================================

-- 1. EXTENSIONES
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "postgis";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- 2. DOMINIO 1: USUARIOS E IDENTIDAD (6 tablas)
CREATE TABLE IF NOT EXISTS roles (
    id_rol UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nombre VARCHAR(30) NOT NULL UNIQUE,
    descripcion TEXT NULL,
    CONSTRAINT chk_roles_nombre CHECK (nombre IN ('cliente', 'propietario', 'administrador'))
);

CREATE TABLE IF NOT EXISTS usuarios (
    id_usuario UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    rut VARCHAR(12) NOT NULL UNIQUE,
    nombres VARCHAR(100) NOT NULL,
    apellidos VARCHAR(120) NOT NULL,
    email VARCHAR(254) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    telefono VARCHAR(20) NULL,
    genero VARCHAR(40) NULL,
    nacionalidad VARCHAR(80) NOT NULL,
    fecha_nacimiento DATE NOT NULL,
    estado_cuenta VARCHAR(20) NOT NULL DEFAULT 'ACTIVA',
    estado_verificacion VARCHAR(20) NOT NULL DEFAULT 'NO_VERIFICADO',
    terminos_aceptados_en TIMESTAMPTZ NOT NULL,
    fecha_registro TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_usuarios_mayoria_edad CHECK (fecha_nacimiento <= CURRENT_DATE - INTERVAL '18 years'),
    CONSTRAINT chk_usuarios_estado_cuenta CHECK (estado_cuenta IN ('ACTIVA', 'SUSPENDIDA')),
    CONSTRAINT chk_usuarios_estado_verificacion CHECK (estado_verificacion IN ('NO_VERIFICADO', 'EN_VERIFICACION', 'VERIFICADO', 'RECHAZADO', 'REVOCADA'))
);

CREATE INDEX IF NOT EXISTS idx_usuarios_estado_cuenta ON usuarios (estado_cuenta);
CREATE INDEX IF NOT EXISTS idx_usuarios_estado_verificacion ON usuarios (estado_verificacion);

CREATE TABLE IF NOT EXISTS usuarios_roles (
    usuario_id UUID NOT NULL,
    rol_id UUID NOT NULL,
    fecha_asignacion TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (usuario_id, rol_id),
    CONSTRAINT fk_usuarios_roles_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_usuarios_roles_rol FOREIGN KEY (rol_id) REFERENCES roles(id_rol) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS perfiles (
    usuario_id UUID PRIMARY KEY,
    descripcion TEXT NULL,
    foto_perfil_url TEXT NULL,
    CONSTRAINT fk_perfiles_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS verificaciones_identidad (
    id_verificacion UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id UUID NOT NULL,
    revisor_id UUID NULL,
    doc_frente_key TEXT NULL,
    doc_reverso_key TEXT NULL,
    selfie_key TEXT NULL,
    estado VARCHAR(20) NOT NULL DEFAULT 'EN_VERIFICACION',
    motivo_decision TEXT NULL,
    fecha_solicitud TIMESTAMPTZ NOT NULL DEFAULT now(),
    fecha_resolucion TIMESTAMPTZ NULL,
    CONSTRAINT fk_verificaciones_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
    CONSTRAINT fk_verificaciones_revisor FOREIGN KEY (revisor_id) REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
    CONSTRAINT uq_verificacion_usuario UNIQUE (id_verificacion, usuario_id),
    CONSTRAINT chk_verificaciones_estado CHECK (estado IN ('EN_VERIFICACION', 'VERIFICADO', 'RECHAZADO', 'REVOCADA')),
    CONSTRAINT chk_verificaciones_motivo CHECK ((estado NOT IN ('RECHAZADO', 'REVOCADA')) OR (motivo_decision IS NOT NULL AND length(trim(motivo_decision)) > 0))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_kyc_en_revision_usuario
    ON verificaciones_identidad (usuario_id)
    WHERE (estado = 'EN_VERIFICACION');
CREATE INDEX IF NOT EXISTS idx_verificaciones_usuario_estado ON verificaciones_identidad (usuario_id, estado);
CREATE INDEX IF NOT EXISTS idx_verificaciones_estado ON verificaciones_identidad (estado);

CREATE TABLE IF NOT EXISTS tokens_recuperacion (
    id_token UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    usuario_id UUID NOT NULL,
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    expira_en TIMESTAMPTZ NOT NULL,
    usado_en TIMESTAMPTZ NULL,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fk_tokens_recuperacion_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
    CONSTRAINT chk_tokens_recuperacion_expira CHECK (expira_en > creado_en)
);

CREATE INDEX IF NOT EXISTS idx_tokens_recuperacion_usuario ON tokens_recuperacion (usuario_id);
CREATE INDEX IF NOT EXISTS idx_tokens_recuperacion_expira ON tokens_recuperacion (expira_en);

-- 3. DOMINIO 2: CATALOGO DE ESPACIOS Y DISPONIBILIDAD (9 tablas)
CREATE TABLE IF NOT EXISTS categorias (
    id_categoria UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nombre VARCHAR(60) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS tipos_espacio (
    id_tipo UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    categoria_id UUID NOT NULL,
    nombre VARCHAR(80) NOT NULL,
    CONSTRAINT fk_tipos_espacio_categoria FOREIGN KEY (categoria_id) REFERENCES categorias(id_categoria) ON DELETE RESTRICT,
    CONSTRAINT uq_tipos_espacio_categoria_nombre UNIQUE (categoria_id, nombre)
);

CREATE TABLE IF NOT EXISTS amenidades (
    id_amenidad UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nombre VARCHAR(80) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS espacios (
    id_espacio UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    propietario_id UUID NOT NULL,
    tipo_id UUID NOT NULL,
    region VARCHAR(80) NOT NULL,
    comuna VARCHAR(80) NOT NULL,
    direccion_privada TEXT NOT NULL,
    ubicacion GEOGRAPHY(Point, 4326) NOT NULL,
    superficie_m2 NUMERIC(10, 2) NULL,
    capacidad INTEGER NULL,
    CONSTRAINT fk_espacios_propietario FOREIGN KEY (propietario_id) REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
    CONSTRAINT fk_espacios_tipo FOREIGN KEY (tipo_id) REFERENCES tipos_espacio(id_tipo) ON DELETE RESTRICT,
    CONSTRAINT chk_espacios_superficie CHECK (superficie_m2 IS NULL OR superficie_m2 > 0),
    CONSTRAINT chk_espacios_capacidad CHECK (capacidad IS NULL OR capacidad > 0)
);

CREATE INDEX IF NOT EXISTS idx_espacios_ubicacion_gist ON espacios USING GIST (ubicacion);
CREATE INDEX IF NOT EXISTS idx_espacios_propietario ON espacios (propietario_id);
CREATE INDEX IF NOT EXISTS idx_espacios_tipo ON espacios (tipo_id);
CREATE INDEX IF NOT EXISTS idx_espacios_region_comuna ON espacios (region, comuna);

CREATE TABLE IF NOT EXISTS espacio_amenidades (
    espacio_id UUID NOT NULL,
    amenidad_id UUID NOT NULL,
    PRIMARY KEY (espacio_id, amenidad_id),
    CONSTRAINT fk_espacio_amenidades_espacio FOREIGN KEY (espacio_id) REFERENCES espacios(id_espacio) ON DELETE CASCADE,
    CONSTRAINT fk_espacio_amenidades_amenidad FOREIGN KEY (amenidad_id) REFERENCES amenidades(id_amenidad) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS publicaciones (
    id_publicacion UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    espacio_id UUID NOT NULL UNIQUE,
    revisor_id UUID NULL,
    titulo VARCHAR(150) NOT NULL,
    descripcion TEXT NOT NULL,
    modalidad VARCHAR(10) NOT NULL,
    precio_unitario NUMERIC(12, 2) NOT NULL,
    condiciones TEXT NULL,
    estado VARCHAR(25) NOT NULL DEFAULT 'PENDIENTE_REVISION',
    motivo_revision TEXT NULL,
    fecha_publicacion TIMESTAMPTZ NOT NULL DEFAULT now(),
    fecha_revision TIMESTAMPTZ NULL,
    CONSTRAINT fk_publicaciones_espacio FOREIGN KEY (espacio_id) REFERENCES espacios(id_espacio) ON DELETE CASCADE,
    CONSTRAINT fk_publicaciones_revisor FOREIGN KEY (revisor_id) REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
    CONSTRAINT uq_publicacion_espacio UNIQUE (id_publicacion, espacio_id),
    CONSTRAINT chk_publicaciones_modalidad CHECK (modalidad IN ('HORA', 'DIA', 'SEMANA', 'MES')),
    CONSTRAINT chk_publicaciones_precio CHECK (precio_unitario > 0),
    CONSTRAINT chk_publicaciones_estado CHECK (estado IN ('PENDIENTE_REVISION', 'APROBADA', 'RECHAZADA', 'INACTIVA')),
    CONSTRAINT chk_publicaciones_motivo CHECK ((estado NOT IN ('RECHAZADA', 'INACTIVA')) OR (motivo_revision IS NOT NULL AND length(trim(motivo_revision)) > 0))
);

CREATE INDEX IF NOT EXISTS idx_publicaciones_estado ON publicaciones (estado);
CREATE INDEX IF NOT EXISTS idx_publicaciones_modalidad_precio ON publicaciones (modalidad, precio_unitario);

CREATE TABLE IF NOT EXISTS fotografias (
    id_fotografia UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    publicacion_id UUID NOT NULL,
    archivo_url TEXT NOT NULL,
    orden SMALLINT NOT NULL,
    CONSTRAINT fk_fotografias_publicacion FOREIGN KEY (publicacion_id) REFERENCES publicaciones(id_publicacion) ON DELETE CASCADE,
    CONSTRAINT uq_fotografias_publicacion_orden UNIQUE (publicacion_id, orden),
    CONSTRAINT chk_fotografias_orden CHECK (orden BETWEEN 1 AND 5)
);

CREATE TABLE IF NOT EXISTS disponibilidad_habitual (
    id_disponibilidad UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    espacio_id UUID NOT NULL,
    dia_semana SMALLINT NOT NULL,
    hora_inicio TIME NOT NULL,
    hora_fin TIME NOT NULL,
    CONSTRAINT fk_disponibilidad_espacio FOREIGN KEY (espacio_id) REFERENCES espacios(id_espacio) ON DELETE CASCADE,
    CONSTRAINT chk_disponibilidad_dia CHECK (dia_semana BETWEEN 0 AND 6),
    CONSTRAINT chk_disponibilidad_horas CHECK (hora_fin > hora_inicio)
);

CREATE INDEX IF NOT EXISTS idx_disponibilidad_espacio_dia ON disponibilidad_habitual (espacio_id, dia_semana);

CREATE TABLE IF NOT EXISTS bloqueos_excepcionales (
    id_bloqueo UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    espacio_id UUID NOT NULL,
    inicio TIMESTAMPTZ NOT NULL,
    fin TIMESTAMPTZ NOT NULL,
    motivo TEXT NULL,
    CONSTRAINT fk_bloqueos_espacio FOREIGN KEY (espacio_id) REFERENCES espacios(id_espacio) ON DELETE CASCADE,
    CONSTRAINT chk_bloqueos_periodo CHECK (fin > inicio),
    CONSTRAINT ex_bloqueos_espacio_periodo EXCLUDE USING gist (espacio_id WITH =, tstzrange(inicio, fin, '[)') WITH &&)
);

CREATE INDEX IF NOT EXISTS idx_bloqueos_espacio_periodo ON bloqueos_excepcionales (espacio_id, inicio, fin);

-- 4. DOMINIO 3: SOLICITUDES, RESERVAS Y PAGOS (6 tablas)
CREATE TABLE IF NOT EXISTS solicitudes_arriendo (
    id_solicitud UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    publicacion_id UUID NOT NULL,
    cliente_id UUID NOT NULL,
    inicio TIMESTAMPTZ NOT NULL,
    fin TIMESTAMPTZ NOT NULL,
    proposito TEXT NOT NULL,
    cantidad_unidades INTEGER NOT NULL,
    importe_total NUMERIC(12, 2) NOT NULL,
    estado VARCHAR(30) NOT NULL DEFAULT 'PENDIENTE_APROBACION',
    motivo_rechazo TEXT NULL,
    fecha_solicitud TIMESTAMPTZ NOT NULL DEFAULT now(),
    fecha_decision TIMESTAMPTZ NULL,
    requiere_verificacion BOOLEAN NOT NULL DEFAULT FALSE,
    verificacion_id UUID NULL,
    kyc_solicitado_en TIMESTAMPTZ NULL,
    kyc_vence_en TIMESTAMPTZ NULL,
    kyc_etapa VARCHAR(30) NULL,
    CONSTRAINT fk_solicitudes_publicacion FOREIGN KEY (publicacion_id) REFERENCES publicaciones(id_publicacion) ON DELETE RESTRICT,
    CONSTRAINT fk_solicitudes_cliente FOREIGN KEY (cliente_id) REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
    CONSTRAINT fk_solicitudes_verificacion_usuario FOREIGN KEY (verificacion_id, cliente_id) REFERENCES verificaciones_identidad(id_verificacion, usuario_id) ON DELETE SET NULL (verificacion_id),
    CONSTRAINT chk_solicitudes_periodo CHECK (fin > inicio),
    CONSTRAINT chk_solicitudes_unidades CHECK (cantidad_unidades > 0),
    CONSTRAINT chk_solicitudes_importe CHECK (importe_total > 0),
    CONSTRAINT chk_solicitudes_estado CHECK (estado IN ('PENDIENTE_APROBACION', 'EN_VERIFICACION_KYC', 'APROBADA', 'RECHAZADA', 'CANCELADA', 'EXPIRADA')),
    CONSTRAINT chk_solicitudes_motivo_rechazo CHECK (estado <> 'RECHAZADA' OR (motivo_rechazo IS NOT NULL AND length(trim(motivo_rechazo)) > 0)),
    CONSTRAINT chk_solicitudes_kyc_etapa CHECK (kyc_etapa IS NULL OR kyc_etapa IN ('NO_REQUERIDA', 'ESPERANDO_ENVIO_1', 'EN_REVISION_1', 'ESPERANDO_REENVIO_2', 'EN_REVISION_2', 'APROBADA', 'RECHAZADA_DEFINITIVA', 'PLAZO_VENCIDO'))
);

CREATE INDEX IF NOT EXISTS idx_solicitudes_publicacion_estado ON solicitudes_arriendo (publicacion_id, estado);
CREATE INDEX IF NOT EXISTS idx_solicitudes_cliente_estado ON solicitudes_arriendo (cliente_id, estado);
CREATE INDEX IF NOT EXISTS idx_solicitudes_kyc_vence ON solicitudes_arriendo (kyc_vence_en);

CREATE TABLE IF NOT EXISTS retenciones (
    id_retencion UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    solicitud_id UUID NOT NULL UNIQUE,
    espacio_id UUID NOT NULL,
    inicio TIMESTAMPTZ NOT NULL,
    fin TIMESTAMPTZ NOT NULL,
    vence_en TIMESTAMPTZ NOT NULL,
    creada_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    estado VARCHAR(20) NOT NULL DEFAULT 'VIGENTE',
    CONSTRAINT fk_retenciones_solicitud FOREIGN KEY (solicitud_id) REFERENCES solicitudes_arriendo(id_solicitud) ON DELETE CASCADE,
    CONSTRAINT fk_retenciones_espacio FOREIGN KEY (espacio_id) REFERENCES espacios(id_espacio) ON DELETE RESTRICT,
    CONSTRAINT chk_retenciones_periodo CHECK (fin > inicio),
    CONSTRAINT chk_retenciones_vence CHECK (vence_en > creada_en),
    CONSTRAINT chk_retenciones_estado CHECK (estado IN ('VIGENTE', 'CONVERTIDA_RESERVA', 'EXPIRADA', 'LIBERADA')),
    CONSTRAINT ex_retenciones_espacio_periodo EXCLUDE USING gist (espacio_id WITH =, tstzrange(inicio, fin, '[)') WITH &&) WHERE (estado = 'VIGENTE')
);

CREATE INDEX IF NOT EXISTS idx_retenciones_espacio_estado ON retenciones (espacio_id, estado, vence_en);

CREATE TABLE IF NOT EXISTS pagos (
    id_pago UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    solicitud_id UUID NOT NULL,
    orden_compra VARCHAR(80) NOT NULL UNIQUE,
    token_webpay VARCHAR(120) NULL UNIQUE,
    monto NUMERIC(12, 2) NOT NULL,
    estado VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    codigo_autorizacion VARCHAR(30) NULL,
    fecha_inicio TIMESTAMPTZ NOT NULL DEFAULT now(),
    fecha_resultado TIMESTAMPTZ NULL,
    CONSTRAINT fk_pagos_solicitud FOREIGN KEY (solicitud_id) REFERENCES solicitudes_arriendo(id_solicitud) ON DELETE RESTRICT,
    CONSTRAINT uq_pago_solicitud_compuesta UNIQUE (id_pago, solicitud_id),
    CONSTRAINT chk_pagos_monto CHECK (monto > 0),
    CONSTRAINT chk_pagos_estado CHECK (estado IN ('PENDIENTE', 'APROBADO', 'RECHAZADO', 'REVISION_ADMIN'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pagos_solicitud_aprobado
    ON pagos (solicitud_id)
    WHERE (estado = 'APROBADO');
CREATE INDEX IF NOT EXISTS idx_pagos_solicitud_estado ON pagos (solicitud_id, estado);

CREATE TABLE IF NOT EXISTS reservas (
    id_reserva UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    solicitud_id UUID NOT NULL UNIQUE,
    pago_id UUID NOT NULL UNIQUE,
    espacio_id UUID NOT NULL,
    inicio TIMESTAMPTZ NOT NULL,
    fin TIMESTAMPTZ NOT NULL,
    importe_bruto NUMERIC(12, 2) NOT NULL,
    comision NUMERIC(12, 2) NOT NULL,
    importe_neto NUMERIC(12, 2) NOT NULL,
    condiciones_pactadas TEXT NULL,
    direccion_acordada TEXT NOT NULL,
    estado VARCHAR(20) NOT NULL DEFAULT 'CONFIRMADA',
    fecha_confirmacion TIMESTAMPTZ NOT NULL DEFAULT now(),
    fecha_cancelacion TIMESTAMPTZ NULL,
    motivo_cancelacion TEXT NULL,
    resolucion_devolucion TEXT NULL,
    CONSTRAINT fk_reservas_solicitud FOREIGN KEY (solicitud_id) REFERENCES solicitudes_arriendo(id_solicitud) ON DELETE RESTRICT,
    CONSTRAINT fk_reservas_pago FOREIGN KEY (pago_id) REFERENCES pagos(id_pago) ON DELETE RESTRICT,
    CONSTRAINT fk_reservas_pago_solicitud FOREIGN KEY (pago_id, solicitud_id) REFERENCES pagos(id_pago, solicitud_id) ON DELETE RESTRICT,
    CONSTRAINT fk_reservas_espacio FOREIGN KEY (espacio_id) REFERENCES espacios(id_espacio) ON DELETE RESTRICT,
    CONSTRAINT uq_reserva_pago_compuesta UNIQUE (id_reserva, pago_id),
    CONSTRAINT chk_reservas_periodo CHECK (fin > inicio),
    CONSTRAINT chk_reservas_importe_bruto CHECK (importe_bruto > 0),
    CONSTRAINT chk_reservas_comision CHECK (comision = ROUND(importe_bruto * 0.10, 2)),
    CONSTRAINT chk_reservas_importe_neto CHECK (importe_neto = importe_bruto - comision),
    CONSTRAINT chk_reservas_estado CHECK (estado IN ('CONFIRMADA', 'FINALIZADA', 'CANCELADA')),
    CONSTRAINT chk_reservas_motivo_cancelacion CHECK (estado <> 'CANCELADA' OR (motivo_cancelacion IS NOT NULL AND length(trim(motivo_cancelacion)) > 0)),
    CONSTRAINT ex_reservas_espacio_periodo EXCLUDE USING gist (espacio_id WITH =, tstzrange(inicio, fin, '[)') WITH &&) WHERE (estado IN ('CONFIRMADA', 'FINALIZADA'))
);

CREATE INDEX IF NOT EXISTS idx_reservas_espacio_estado_periodo ON reservas (espacio_id, estado, inicio, fin);

CREATE TABLE IF NOT EXISTS comprobantes (
    id_comprobante UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reserva_id UUID NOT NULL UNIQUE,
    pago_id UUID NOT NULL UNIQUE,
    folio VARCHAR(50) NOT NULL UNIQUE,
    archivo_url TEXT NULL,
    fecha_emision TIMESTAMPTZ NOT NULL DEFAULT now(),
    leyenda_prueba TEXT NOT NULL,
    CONSTRAINT fk_comprobantes_reserva_pago FOREIGN KEY (reserva_id, pago_id) REFERENCES reservas(id_reserva, pago_id) ON DELETE RESTRICT,
    CONSTRAINT fk_comprobantes_pago FOREIGN KEY (pago_id) REFERENCES pagos(id_pago) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS valoraciones (
    id_valoracion UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reserva_id UUID NOT NULL,
    autor_id UUID NOT NULL,
    destinatario_id UUID NOT NULL,
    espacio_id UUID NULL,
    puntuacion SMALLINT NOT NULL,
    comentario TEXT NULL,
    visible BOOLEAN NOT NULL DEFAULT TRUE,
    motivo_ocultacion TEXT NULL,
    CONSTRAINT fk_valoraciones_reserva FOREIGN KEY (reserva_id) REFERENCES reservas(id_reserva) ON DELETE RESTRICT,
    CONSTRAINT fk_valoraciones_autor FOREIGN KEY (autor_id) REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
    CONSTRAINT fk_valoraciones_destinatario FOREIGN KEY (destinatario_id) REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
    CONSTRAINT fk_valoraciones_espacio FOREIGN KEY (espacio_id) REFERENCES espacios(id_espacio) ON DELETE SET NULL,
    CONSTRAINT uq_valoraciones_reserva_autor UNIQUE (reserva_id, autor_id),
    CONSTRAINT chk_valoraciones_autor_destinatario CHECK (autor_id <> destinatario_id),
    CONSTRAINT chk_valoraciones_puntuacion CHECK (puntuacion BETWEEN 1 AND 5),
    CONSTRAINT chk_valoraciones_motivo_ocultacion CHECK (visible = TRUE OR (motivo_ocultacion IS NOT NULL AND length(trim(motivo_ocultacion)) > 0))
);

CREATE INDEX IF NOT EXISTS idx_valoraciones_espacio_visible ON valoraciones (espacio_id, visible);
CREATE INDEX IF NOT EXISTS idx_valoraciones_destinatario_visible ON valoraciones (destinatario_id, visible);

-- 5. DOMINIO 4: AUDITORIA Y TRAZABILIDAD (1 tabla)
CREATE TABLE IF NOT EXISTS auditoria_acciones (
    id_evento UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    actor_id UUID NULL,
    entidad VARCHAR(60) NOT NULL,
    identificador_objeto UUID NOT NULL,
    accion VARCHAR(80) NOT NULL,
    detalle JSONB NULL,
    fecha TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT fk_auditoria_actor FOREIGN KEY (actor_id) REFERENCES usuarios(id_usuario) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_auditoria_entidad_objeto ON auditoria_acciones (entidad, identificador_objeto);
CREATE INDEX IF NOT EXISTS idx_auditoria_actor ON auditoria_acciones (actor_id);
CREATE INDEX IF NOT EXISTS idx_auditoria_fecha ON auditoria_acciones (fecha);

-- 6. CATALOGOS MAESTROS INICIALES
INSERT INTO roles (nombre, descripcion) VALUES
    ('cliente', 'Usuario arrendatario que explora espacios, solicita arriendos y realiza pagos de prueba.'),
    ('propietario', 'Usuario con identidad verificada habilitado para publicar espacios y gestionar reservas.'),
    ('administrador', 'Cuenta interna encargada de verificar identidades KYC, moderar publicaciones y supervisar operaciones.')
ON CONFLICT (nombre) DO NOTHING;

INSERT INTO categorias (nombre) VALUES
    ('Espacios Cerrados'),
    ('Espacios Abiertos')
ON CONFLICT (nombre) DO NOTHING;


-- Extensión de soporte: tickets internos del contacto local.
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
