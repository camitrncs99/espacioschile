import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, NotFoundException, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { createHash, randomUUID } from 'crypto';
import { homedir } from 'os';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import { resolve } from 'path';
import { JwtAuthGuard, AllowSuspended } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';
import { attachBookingEvidence, resolveBookingEvidence } from './booking-kyc';

const NAMES = ['frente', 'reverso', 'selfie'] as const;

@Controller('kyc')
@UseGuards(JwtAuthGuard)
export class KycController {
  constructor(private readonly db: DataSource) {}

  private demo() {
    if (process.env.KYC_DEMO !== 'true' || process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('La verificación ficticia solo está habilitada en el entorno de pruebas');
    }
  }

  private isAdmin(user: Usuario) {
    return user.usuarioRoles?.some(r => r.rol?.nombre === RoleName.ADMINISTRADOR);
  }

  private client(user: Usuario) {
    if (this.isAdmin(user) || !user.usuarioRoles?.some(r => r.rol?.nombre === RoleName.CLIENTE)) {
      throw new ForbiddenException('Esta operación requiere una cuenta cliente');
    }
  }

  private admin(user: Usuario) {
    if (!this.isAdmin(user)) throw new ForbiddenException('Acceso exclusivo de administración');
  }

  private dir(id: string) {
    const database = createHash('sha256').update(process.env.KYC_STORAGE_NAMESPACE || process.env.DB_NAME || 'espacioschile_db').digest('hex');
    return resolve(homedir(), '.espacioschile-kyc-test', database, id);
  }

  private async audit(manager: EntityManager, user: Usuario, id: string, action: string, detail: object = {}) {
    await manager.query(
      "INSERT INTO auditoria_acciones (actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'verificaciones_identidad',$2,$3,$4::jsonb)",
      [user.id, id, action, JSON.stringify(detail)],
    );
  }

  private image(value: unknown): Buffer {
    if (typeof value !== 'string' || value.length > 1500000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) {
      throw new BadRequestException('Cada evidencia debe ser una imagen JPEG de prueba de hasta 1 MB');
    }
    const bytes = Buffer.from(value.slice('data:image/jpeg;base64,'.length), 'base64');
    if (bytes.length < 4 || bytes.length > 1048576 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[bytes.length - 2] !== 255 || bytes[bytes.length - 1] !== 217) {
      throw new BadRequestException('Imagen JPEG inválida');
    }
    return bytes;
  }

  @Get('me')
  @AllowSuspended()
  async me(@CurrentUser() user: Usuario) {
    this.client(user);
    const [last] = await this.db.query(
      'SELECT id_verificacion AS id,estado,motivo_decision,fecha_solicitud,fecha_resolucion FROM verificaciones_identidad WHERE usuario_id=$1 ORDER BY fecha_solicitud DESC,id_verificacion DESC LIMIT 1',
      [user.id],
    );
    return { estado: user.estadoVerificacion, roles: user.usuarioRoles.map(r => r.rol.nombre), solicitud: last || null };
  }

  @Post('request')
  async request(@Body() body: { frente?: string; reverso?: string; selfie?: string; soloPrueba?: boolean }, @CurrentUser() user: Usuario) {
    this.demo();
    this.client(user);
    if (body?.soloPrueba !== true) throw new BadRequestException('Confirma que las imágenes son ficticias');
    const images = NAMES.map(name => this.image(body[name]));
    const id = randomUUID();
    const dir = this.dir(id);
    let created = false;
    try {
      return await this.db.transaction(async manager => {
        const [account] = await manager.query('SELECT estado_verificacion FROM usuarios WHERE id_usuario=$1 FOR UPDATE', [user.id]);
        if (!account || !['NO_VERIFICADO','RECHAZADO','REVOCADA'].includes(account.estado_verificacion)) {
          throw new ConflictException('Ya tienes una verificación en revisión o aprobada');
        }
        await mkdir(dir, { recursive: true, mode: 0o700 });
        created = true;
        for (let i = 0; i < NAMES.length; i++) {
          await writeFile(resolve(dir, NAMES[i] + '.jpg'), images[i], { flag: 'wx', mode: 0o600 });
        }
        const [row] = await manager.query(
          "INSERT INTO verificaciones_identidad (id_verificacion,usuario_id,doc_frente_key,doc_reverso_key,selfie_key,estado) VALUES ($1,$2,$3,$4,$5,'EN_VERIFICACION') RETURNING id_verificacion AS id,estado,fecha_solicitud",
          [id, user.id, ...NAMES.map(name => 'demo/' + id + '/' + name + '.jpg')],
        );
        await manager.query("UPDATE usuarios SET estado_verificacion='EN_VERIFICACION' WHERE id_usuario=$1", [user.id]);
        await attachBookingEvidence(manager, user.id, id);
        await this.audit(manager, user, id, 'SOLICITAR_VERIFICACION_DEMO');
        return row;
      });
    } catch (error) {
      if (created) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }
  }

  @Get('admin')
  async list(@CurrentUser() user: Usuario) {
    this.demo();
    this.admin(user);
    return this.db.query(
      `SELECT v.id_verificacion AS id,v.estado,v.motivo_decision,v.fecha_solicitud,v.fecha_resolucion,
       u.id_usuario AS usuario_id,u.nombres,u.apellidos,u.email,
       COALESCE(v.doc_frente_key LIKE 'demo/%' AND v.doc_reverso_key LIKE 'demo/%' AND v.selfie_key LIKE 'demo/%',false) AS evidencia_demo
       FROM verificaciones_identidad v JOIN usuarios u ON u.id_usuario=v.usuario_id
       ORDER BY v.fecha_solicitud DESC`,
    );
  }

  @Get('admin/:id/evidence')
  @Header('Cache-Control', 'no-store')
  async evidence(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: Usuario) {
    this.demo();
    this.admin(user);
    const [row] = await this.db.query('SELECT doc_frente_key,doc_reverso_key,selfie_key FROM verificaciones_identidad WHERE id_verificacion=$1', [id]);
    if (!row || ![row.doc_frente_key,row.doc_reverso_key,row.selfie_key].every((key, i) => key === 'demo/' + id + '/' + NAMES[i] + '.jpg')) {
      throw new NotFoundException('La evidencia de este registro no está disponible');
    }
    try {
      const files = await Promise.all(NAMES.map(name => readFile(resolve(this.dir(id), name + '.jpg'))));
      return Object.fromEntries(NAMES.map((name, i) => [name, 'data:image/jpeg;base64,' + files[i].toString('base64')]));
    } catch {
      throw new NotFoundException('No se encontraron los archivos de prueba');
    }
  }

  @Patch('admin/:id/decision')
  async decision(@Param('id', ParseUUIDPipe) id: string, @Body() body: { estado?: string; motivo?: string }, @CurrentUser() user: Usuario) {
    this.demo();
    this.admin(user);
    if (body?.estado !== 'VERIFICADO' && body?.estado !== 'RECHAZADO') throw new BadRequestException('Decisión no válida');
    const motivo = typeof body.motivo === 'string' ? body.motivo.trim() : '';
    if (motivo.length > 500 || (body.estado === 'RECHAZADO' && motivo.length < 8)) throw new BadRequestException('Indica un motivo de rechazo de entre 8 y 500 caracteres');
    return this.db.transaction(async manager => {
      const [first] = await manager.query('SELECT usuario_id FROM verificaciones_identidad WHERE id_verificacion=$1', [id]);
      if (!first) throw new NotFoundException('Solicitud no encontrada');
      if (first.usuario_id === user.id) throw new ForbiddenException('No puedes revisar tu propia identidad');
      await manager.query('SELECT id_usuario FROM usuarios WHERE id_usuario=$1 FOR UPDATE', [first.usuario_id]);
      const [row] = await manager.query('SELECT estado,doc_frente_key,doc_reverso_key,selfie_key FROM verificaciones_identidad WHERE id_verificacion=$1 FOR UPDATE', [id]);
      if (!row || row.estado !== 'EN_VERIFICACION') throw new ConflictException('La solicitud ya fue resuelta');
      if (body.estado === 'VERIFICADO') {
        const keys = [row.doc_frente_key,row.doc_reverso_key,row.selfie_key];
        if (!keys.every((key, i) => key === 'demo/' + id + '/' + NAMES[i] + '.jpg')) throw new BadRequestException('No hay evidencia ficticia disponible para aprobar');
        try { await Promise.all(NAMES.map(name => readFile(resolve(this.dir(id), name + '.jpg')))); }
        catch { throw new BadRequestException('Faltan archivos de evidencia'); }
      }
      await manager.query('UPDATE verificaciones_identidad SET estado=$2,motivo_decision=$3,revisor_id=$4,fecha_resolucion=NOW() WHERE id_verificacion=$1', [id, body.estado, motivo || null, user.id]);
      await manager.query('UPDATE usuarios SET estado_verificacion=$2 WHERE id_usuario=$1', [first.usuario_id, body.estado]);
      await resolveBookingEvidence(manager, first.usuario_id, id, body.estado === 'VERIFICADO');
      await this.audit(manager, user, id, 'RESOLVER_VERIFICACION_DEMO', { estado: body.estado });
      return { id, estado: body.estado };
    });
  }

  @Post('owner')
  async owner(@CurrentUser() user: Usuario) {
    this.demo();
    this.client(user);
    await this.db.transaction(async manager => {
      const [account] = await manager.query('SELECT estado_verificacion FROM usuarios WHERE id_usuario=$1 FOR UPDATE', [user.id]);
      if (account?.estado_verificacion !== 'VERIFICADO') throw new ForbiddenException('Debes tener la identidad verificada antes de habilitar funciones de propietario');
      const rows = await manager.query(
        "INSERT INTO usuarios_roles (usuario_id,rol_id) SELECT $1,id_rol FROM roles WHERE nombre='propietario' ON CONFLICT DO NOTHING RETURNING rol_id",
        [user.id],
      );
      if (rows.length) await manager.query(
        "INSERT INTO auditoria_acciones (actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'usuarios',$1,'HABILITAR_PROPIETARIO_DEMO',$2::jsonb)",
        [user.id, JSON.stringify({ rol: 'propietario' })],
      );
    });
    const roles = await this.db.query('SELECT r.nombre FROM usuarios_roles ur JOIN roles r ON r.id_rol=ur.rol_id WHERE ur.usuario_id=$1', [user.id]);
    return { estado: 'VERIFICADO', roles: roles.map(r => r.nombre) };
  }
}
