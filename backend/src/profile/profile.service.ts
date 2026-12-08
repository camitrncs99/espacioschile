import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

const PHOTO_LIMIT = 512 * 1024;

export function validateProfile(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new BadRequestException('Datos de perfil inválidos');
  const input = body as Record<string, unknown>;
  const keys = Object.keys(input);
  if (!keys.length || keys.some(key => !['telefono', 'descripcion', 'foto'].includes(key)))
    throw new BadRequestException('Solo se permite editar teléfono, descripción y fotografía');
  const result: { telefono?: string | null; descripcion?: string | null; foto?: string | null } = {};
  if ('telefono' in input) {
    const value = input.telefono;
    if (value !== null && (typeof value !== 'string' || value.length > 20 ||
      (value.trim() && (!/^\+?[0-9 ()-]+$/.test(value.trim()) || !/^\d{6,15}$/.test(value.replace(/\D/g, ''))))))
      throw new BadRequestException('Introduce un teléfono válido de 6 a 15 dígitos');
    result.telefono = typeof value === 'string' ? value.trim() || null : null;
  }
  if ('descripcion' in input) {
    const value = input.descripcion;
    if (value !== null && (typeof value !== 'string' || value.length > 1000))
      throw new BadRequestException('La descripción admite hasta 1000 caracteres');
    result.descripcion = typeof value === 'string' ? value.trim() || null : null;
  }
  if ('foto' in input) {
    const value = input.foto;
    if (value === null) result.foto = null;
    else {
      const prefix = 'data:image/jpeg;base64,';
      if (typeof value !== 'string' || !value.startsWith(prefix) || value.length > prefix.length + 4 * Math.ceil(PHOTO_LIMIT / 3))
        throw new BadRequestException('La foto debe ser JPEG y pesar como máximo 512 KB');
      const encoded = value.slice(prefix.length);
      const decoded = Buffer.from(encoded, 'base64');
      if (decoded.length < 5 || decoded.length > PHOTO_LIMIT || decoded.toString('base64') !== encoded ||
          decoded[0] !== 0xff || decoded[1] !== 0xd8 || decoded[2] !== 0xff ||
          decoded[decoded.length - 2] !== 0xff || decoded[decoded.length - 1] !== 0xd9)
        throw new BadRequestException('Fotografía JPEG inválida');
      result.foto = value;
    }
  }
  return result;
}

@Injectable()
export class ProfileService {
  constructor(private readonly db: DataSource) {}

  private roles(user: Usuario) {
    const roles = (user.usuarioRoles || []).map(r => r.rol?.nombre).filter(Boolean);
    if (roles.includes(RoleName.ADMINISTRADOR) ||
        !roles.some(r => r === RoleName.CLIENTE || r === RoleName.PROPIETARIO))
      throw new ForbiddenException('Perfil disponible para clientes y propietarios');
    return roles;
  }

  private async read(manager: EntityManager, user: Usuario) {
    const roles = this.roles(user);
    const [row] = await manager.query(`SELECT u.id_usuario AS id,u.nombres,u.apellidos,u.email,u.rut,
      u.telefono,u.genero,u.nacionalidad,u.fecha_nacimiento,u.estado_verificacion,
      p.descripcion,p.foto_perfil_url AS foto
      FROM usuarios u LEFT JOIN perfiles p ON p.usuario_id=u.id_usuario
      WHERE u.id_usuario=$1 AND u.estado_cuenta='ACTIVA'`, [user.id]);
    if (!row) throw new NotFoundException('Perfil no disponible');
    return { ...row, roles };
  }

  me(user: Usuario) { return this.read(this.db.manager, user); }

  update(user: Usuario, body: unknown) {
    this.roles(user);
    const input = validateProfile(body);
    return this.db.transaction(async manager => {
      const [account] = await manager.query("SELECT id_usuario FROM usuarios WHERE id_usuario=$1 AND estado_cuenta='ACTIVA' FOR UPDATE", [user.id]);
      if (!account) throw new NotFoundException('Perfil no disponible');
      if (input.telefono !== undefined)
        await manager.query('UPDATE usuarios SET telefono=$2 WHERE id_usuario=$1', [user.id, input.telefono]);
      if (input.descripcion !== undefined || input.foto !== undefined) {
        await manager.query('INSERT INTO perfiles(usuario_id) VALUES ($1) ON CONFLICT(usuario_id) DO NOTHING', [user.id]);
        if (input.descripcion !== undefined)
          await manager.query('UPDATE perfiles SET descripcion=$2 WHERE usuario_id=$1', [user.id, input.descripcion]);
        if (input.foto !== undefined)
          await manager.query('UPDATE perfiles SET foto_perfil_url=$2 WHERE usuario_id=$1', [user.id, input.foto]);
      }
      return this.read(manager, user);
    });
  }
}
