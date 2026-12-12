import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, NotFoundException, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

export function decodeTaxPdf(value: unknown): Buffer {
  const prefix = 'data:application/pdf;base64,';
  if (typeof value !== 'string' || !value.startsWith(prefix) || value.length > prefix.length + 4 * Math.ceil(5242880 / 3))
    throw new BadRequestException('Adjunta un PDF de hasta 5 MB');
  const encoded = value.slice(prefix.length);
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.toString('base64') !== encoded || bytes.length > 5242880 ||
      bytes.subarray(0,5).toString() !== '%PDF-' || !/%%EOF\s*$/.test(bytes.subarray(-1024).toString()))
    throw new BadRequestException('PDF inválido');
  return bytes;
}

@Controller('tributary')
@UseGuards(JwtAuthGuard)
export class TributaryController {
  constructor(private readonly db: DataSource) {}
  private has(user: Usuario, role: RoleName) { return user.usuarioRoles?.some(r => r.rol.nombre === role); }
  private client(user: Usuario) {
    if (!this.has(user, RoleName.CLIENTE) || this.has(user, RoleName.ADMINISTRADOR)) throw new ForbiddenException('Acceso de cliente requerido');
  }
  private admin(user: Usuario) {
    if (!this.has(user, RoleName.ADMINISTRADOR)) throw new ForbiddenException('Acceso exclusivo de administración');
  }
  private demo() {
    if (process.env.SII_DEMO !== 'true' || process.env.NODE_ENV === 'production')
      throw new ForbiddenException('Acreditación académica deshabilitada');
  }
  @Header('Cache-Control', 'no-store')
  @Get('me')
  async me(@CurrentUser() user: Usuario) {
    this.client(user);
    const [solicitud] = await this.db.query('SELECT id,estado,fecha_solicitud,fecha_resolucion,motivo,consulta_simulada FROM acreditaciones_tributarias WHERE usuario_id=$1 ORDER BY fecha_solicitud DESC LIMIT 1',[user.id]);
    return { solicitud: solicitud || null, roles: user.usuarioRoles.map(r=>r.rol.nombre), kycStatus: user.estadoVerificacion };
  }
  @Post('request')
  async request(@CurrentUser() user: Usuario, @Body() body: { documento?: unknown; soloPrueba?: boolean }) {
    this.demo(); this.client(user);
    if (body?.soloPrueba !== true) throw new BadRequestException('Confirma que el documento es ficticio');
    const pdf = decodeTaxPdf(body.documento);
    return this.db.transaction(async m=>{
      const [account] = await m.query('SELECT estado_cuenta FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[user.id]);
      if (account?.estado_cuenta !== 'ACTIVA') throw new ForbiddenException('Cuenta no habilitada');
      const [owner] = await m.query("SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id_rol=ur.rol_id WHERE ur.usuario_id=$1 AND r.nombre='propietario'",[user.id]);
      if (owner) throw new ConflictException('Ya tienes funciones de propietario');
      const [open] = await m.query("SELECT 1 FROM acreditaciones_tributarias WHERE usuario_id=$1 AND estado IN ('PENDIENTE_REVISION','APROBADA')",[user.id]);
      if (open) throw new ConflictException('Ya tienes una solicitud pendiente o aprobada');
      // Simulación explícita: nunca afirma que el RUT tiene inicio de actividades real.
      const [row] = await m.query("INSERT INTO acreditaciones_tributarias(usuario_id,documento) VALUES ($1,$2) RETURNING id,estado,consulta_simulada",[user.id,pdf]);
      await m.query("INSERT INTO auditoria_acciones(actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'acreditaciones_tributarias',$2,'SOLICITAR_ACREDITACION_TRIBUTARIA',$3::jsonb)",[user.id,row.id,JSON.stringify({modo:'SIMULADO'})]);
      return row;
    });
  }
  @Header('Cache-Control', 'no-store')
  @Get('admin')
  async list(@CurrentUser() user: Usuario) {
    this.demo(); this.admin(user);
    return this.db.query('SELECT a.id,a.estado,a.fecha_solicitud,a.fecha_resolucion,a.motivo,a.consulta_simulada,u.nombres,u.apellidos,u.rut,u.email FROM acreditaciones_tributarias a JOIN usuarios u ON u.id_usuario=a.usuario_id ORDER BY a.fecha_solicitud DESC');
  }
  @Header('Cache-Control', 'no-store')
  @Get('admin/:id/document')
  async document(@CurrentUser() user: Usuario,@Param('id',ParseUUIDPipe) id:string) {
    this.demo(); this.admin(user);
    const [row]=await this.db.query('SELECT documento FROM acreditaciones_tributarias WHERE id=$1',[id]);
    if (!row) throw new NotFoundException('Solicitud inexistente');
    return { documento: row.documento.toString('base64') };
  }
  @Patch('admin/:id/decision')
  async decide(@CurrentUser() user: Usuario,@Param('id',ParseUUIDPipe) id:string,@Body() body:{estado?:string;motivo?:string}) {
    this.demo(); this.admin(user);
    const estado=body?.estado;
    const motivo=typeof body?.motivo==='string'?body.motivo.trim():'';
    if (!['APROBADA','RECHAZADA'].includes(estado) || motivo.length>500 || (estado==='RECHAZADA' && motivo.length<8)) throw new BadRequestException('Decisión inválida; indica un motivo de rechazo de 8 a 500 caracteres');
    return this.db.transaction(async m=>{
      const [first]=await m.query('SELECT usuario_id FROM acreditaciones_tributarias WHERE id=$1',[id]);
      if (!first) throw new NotFoundException('Solicitud inexistente');
      if (first.usuario_id===user.id) throw new ForbiddenException('No puedes revisar tu solicitud');
      const [account]=await m.query('SELECT estado_cuenta FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[first.usuario_id]);
      const [row]=await m.query('SELECT estado FROM acreditaciones_tributarias WHERE id=$1 FOR UPDATE',[id]);
      if (row?.estado!=='PENDIENTE_REVISION') throw new ConflictException('Solicitud ya resuelta');
      if (estado==='APROBADA') {
        if (account?.estado_cuenta!=='ACTIVA') throw new ForbiddenException('La cuenta está suspendida');
        const [role]=await m.query("SELECT id_rol FROM roles WHERE nombre='propietario'");
        if (!role) throw new ConflictException('Rol propietario no configurado');
        await m.query('INSERT INTO usuarios_roles(usuario_id,rol_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',[first.usuario_id,role.id_rol]);
      }
      await m.query('UPDATE acreditaciones_tributarias SET estado=$2,motivo=$3,revisor_id=$4,fecha_resolucion=NOW() WHERE id=$1',[id,estado,motivo||null,user.id]);
      await m.query("INSERT INTO auditoria_acciones(actor_id,entidad,identificador_objeto,accion,detalle) VALUES ($1,'acreditaciones_tributarias',$2,'RESOLVER_ACREDITACION_TRIBUTARIA',$3::jsonb)",[user.id,id,JSON.stringify({estado,modo:'SIMULADO'})]);
      return {id,estado};
    });
  }
}
