import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { JwtAuthGuard, AllowSuspended } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

@Controller('support/tickets')
@UseGuards(JwtAuthGuard)
export class SupportController {
  constructor(private readonly dataSource: DataSource) {}

  private requireAdmin(user: Usuario) {
    if (!user.usuarioRoles?.some(r => r.rol?.nombre === RoleName.ADMINISTRADOR)) {
      throw new ForbiddenException('Acceso exclusivo de administración');
    }
  }

  @Post()
  @AllowSuspended()
  async create(@Body() body: { asunto?: string; mensaje?: string }, @CurrentUser() user: Usuario) {
    if (typeof body?.asunto !== 'string' || typeof body?.mensaje !== 'string') {
      throw new BadRequestException('Completa el asunto y el mensaje');
    }
    const asunto = body.asunto.trim(), mensaje = body.mensaje.trim();
    if (asunto.length < 5 || asunto.length > 120 || mensaje.length < 10 || mensaje.length > 3000) {
      throw new BadRequestException('Asunto: entre 5 y 120 caracteres; mensaje: entre 10 y 3000 caracteres');
    }
    return this.dataSource.transaction(async manager=>{
      const [ticket]=await manager.query('INSERT INTO incidencias_soporte (usuario_id,asunto,mensaje) VALUES ($1,$2,$3) RETURNING id_incidencia AS id,numero,estado,creada_en',[user.id,asunto,mensaje]);
      await manager.query("INSERT INTO auditoria_acciones(actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'incidencias_soporte',$2,'CREAR_INCIDENCIA',$3::jsonb)",[user.id,ticket.id,JSON.stringify({estado:ticket.estado})]);
      return ticket;
    });
  }

  @Get('mine')
  @AllowSuspended()
  mine(@CurrentUser() user: Usuario) {
    return this.dataSource.query(
      'SELECT id_incidencia AS id,numero,asunto,mensaje,estado,creada_en,actualizada_en FROM incidencias_soporte WHERE usuario_id=$1 ORDER BY numero DESC',
      [user.id],
    );
  }

  @Get()
  list(@CurrentUser() user: Usuario) {
    this.requireAdmin(user);
    return this.dataSource.query(
      `SELECT i.id_incidencia AS id,i.numero,i.asunto,i.mensaje,i.estado,i.creada_en,i.actualizada_en,
       u.id_usuario AS usuario_id,u.nombres,u.apellidos,u.email
       FROM incidencias_soporte i JOIN usuarios u ON u.id_usuario=i.usuario_id ORDER BY i.numero DESC`,
    );
  }

  @Patch(':id/status')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() body: { estado?: string }, @CurrentUser() user: Usuario) {
    this.requireAdmin(user);
    if (!['ABIERTA', 'EN_REVISION', 'RESUELTA'].includes(body?.estado || '')) {
      throw new BadRequestException('Estado de incidencia inválido');
    }
    return this.dataSource.transaction(async manager => {
      const rows = await manager.query('SELECT id_incidencia FROM incidencias_soporte WHERE id_incidencia=$1 FOR UPDATE', [id]);
      if (!rows.length) throw new NotFoundException('Incidencia no encontrada');
      await manager.query('UPDATE incidencias_soporte SET estado=$2,actualizada_en=NOW() WHERE id_incidencia=$1', [id, body.estado]);
      await manager.query(
        "INSERT INTO auditoria_acciones (actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'incidencias_soporte',$2,'ACTUALIZAR_ESTADO_INCIDENCIA',$3::jsonb)",
        [user.id, id, JSON.stringify({ estado: body.estado })],
      );
      return { id, estado: body.estado };
    });
  }
}
