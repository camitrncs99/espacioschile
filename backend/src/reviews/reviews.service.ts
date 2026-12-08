import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

export function validateReview(body: { puntuacion?: unknown; comentario?: unknown }) {
  if (!Number.isInteger(body?.puntuacion) || Number(body.puntuacion)<1 || Number(body.puntuacion)>5)
    throw new BadRequestException('Selecciona entre 1 y 5 estrellas');
  if (body.comentario!==undefined && body.comentario!==null &&
      (typeof body.comentario!=='string'||body.comentario.length>1000))
    throw new BadRequestException('El comentario admite hasta 1000 caracteres');
  return {puntuacion:Number(body.puntuacion),comentario:typeof body.comentario==='string'?body.comentario.trim()||null:null};
}

@Injectable()
export class ReviewsService {
  constructor(private readonly db:DataSource) {}
  private requireAdmin(user:Usuario) {
    if(!user.usuarioRoles?.some(r=>r.rol?.nombre===RoleName.ADMINISTRADOR))throw new ForbiddenException('Acceso exclusivo de administración');
  }

  private async participant(manager:EntityManager,id:string,userId:string,lock=false) {
    const [row]=await manager.query(`SELECT r.estado,r.fin,r.espacio_id,s.cliente_id,e.propietario_id
      FROM reservas r JOIN solicitudes_arriendo s ON s.id_solicitud=r.solicitud_id
      JOIN espacios e ON e.id_espacio=r.espacio_id JOIN pagos p ON p.id_pago=r.pago_id
      WHERE r.id_reserva=$1 AND p.estado='APROBADO'${lock?' FOR UPDATE OF r':''}`,[id]);
    if(!row||(row.cliente_id!==userId&&row.propietario_id!==userId))throw new NotFoundException('Reserva no encontrada');
    if(row.estado!=='FINALIZADA'||new Date(row.fin)>new Date())throw new BadRequestException('Solo puedes valorar una reserva finalizada');
    return {destinatario:row.cliente_id===userId?row.propietario_id:row.cliente_id,espacio:row.cliente_id===userId?row.espacio_id:null};
  }

  private async findOwn(manager:EntityManager,id:string,userId:string) {
    const [row]=await manager.query(`SELECT id_valoracion AS id,puntuacion,comentario,visible,motivo_ocultacion
      FROM valoraciones WHERE reserva_id=$1 AND autor_id=$2`,[id,userId]);
    return row||null;
  }

  async mine(id:string,user:Usuario) {
    const target=await this.participant(this.db.manager,id,user.id);
    return {valoracion:await this.findOwn(this.db.manager,id,user.id),tipo:target.espacio?'ESPACIO':'CLIENTE'};
  }

  async save(id:string,user:Usuario,body:{puntuacion?:unknown;comentario?:unknown},edit:boolean) {
    const input=validateReview(body);
    return this.db.transaction(async manager=>{
      const target=await this.participant(manager,id,user.id,true);
      const old=await this.findOwn(manager,id,user.id);
      if(edit&&!old)throw new NotFoundException('No existe una valoración propia');
      if(!edit&&old)throw new ConflictException('Ya valoraste esta reserva');
      if(edit){
        await manager.query('UPDATE valoraciones SET puntuacion=$2,comentario=$3 WHERE id_valoracion=$1',[old.id,input.puntuacion,input.comentario]);
      }else{
        // Si el autor eliminó una valoración moderada, recrearla no elude la ocultación.
        const [prior]=await manager.query(`SELECT detalle->>'motivo' AS motivo FROM auditoria_acciones
          WHERE entidad='valoraciones' AND accion='OCULTAR_VALORACION' AND detalle->>'reservaId'=$1
            AND detalle->>'autorId'=$2 ORDER BY fecha DESC LIMIT 1`,[id,user.id]);
        await manager.query(`INSERT INTO valoraciones(reserva_id,autor_id,destinatario_id,espacio_id,puntuacion,comentario,visible,motivo_ocultacion)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,[id,user.id,target.destinatario,target.espacio,input.puntuacion,input.comentario,!prior,prior?.motivo||null]);
      }
      return this.findOwn(manager,id,user.id);
    });
  }

  async remove(id:string,user:Usuario) {
    return this.db.transaction(async manager=>{
      await this.participant(manager,id,user.id,true);
      const old=await this.findOwn(manager,id,user.id);
      if(!old)throw new NotFoundException('No existe una valoración propia');
      await manager.query('DELETE FROM valoraciones WHERE id_valoracion=$1',[old.id]);
      return {eliminada:true};
    });
  }

  private async publicReviews(condition:string,id:string) {
    const rows=await this.db.query(`SELECT v.puntuacion,v.comentario,u.nombres AS autor
      FROM valoraciones v JOIN usuarios u ON u.id_usuario=v.autor_id
      WHERE v.visible=TRUE AND ${condition} ORDER BY v.id_valoracion`,[id]);
    const cantidad=rows.length;
    const promedio=cantidad?Math.round(rows.reduce((n,r)=>n+Number(r.puntuacion),0)*10/cantidad)/10:null;
    return {promedio,cantidad,valoraciones:rows};
  }

  async space(publicationId:string) {
    const [p]=await this.db.query(`SELECT e.id_espacio,e.propietario_id,u.nombres,u.apellidos,u.estado_verificacion,pr.foto_perfil_url
      FROM publicaciones p JOIN espacios e ON e.id_espacio=p.espacio_id JOIN usuarios u ON u.id_usuario=e.propietario_id
      LEFT JOIN perfiles pr ON pr.usuario_id=u.id_usuario
      WHERE p.id_publicacion=$1 AND p.estado='APROBADA' AND u.estado_cuenta='ACTIVA'`,[publicationId]);
    if(!p)throw new NotFoundException('Publicación no disponible');
    const [ratings]=await this.db.query('SELECT COUNT(*)::int AS cantidad,ROUND(AVG(puntuacion),1)::float AS promedio FROM valoraciones WHERE destinatario_id=$1 AND visible=TRUE',[p.propietario_id]);
    return {...await this.publicReviews('v.espacio_id=$1',p.id_espacio),propietario:{id:p.propietario_id,nombre:[p.nombres,p.apellidos].join(' '),verificado:p.estado_verificacion==='VERIFICADO',foto:p.foto_perfil_url,...ratings}};
  }

  async profile(id:string) {
    const [u]=await this.db.query(`SELECT u.id_usuario,u.nombres,u.apellidos,u.estado_verificacion,p.descripcion,p.foto_perfil_url
      FROM usuarios u LEFT JOIN perfiles p ON p.usuario_id=u.id_usuario
      WHERE u.id_usuario=$1 AND u.estado_cuenta='ACTIVA'
      AND EXISTS(SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id_rol=ur.rol_id WHERE ur.usuario_id=u.id_usuario AND r.nombre IN ('cliente','propietario'))
      AND NOT EXISTS(SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id_rol=ur.rol_id WHERE ur.usuario_id=u.id_usuario AND r.nombre='administrador')`,[id]);
    if(!u)throw new NotFoundException('Perfil no disponible');
    return {id:u.id_usuario,nombre:[u.nombres,u.apellidos].join(' '),verificado:u.estado_verificacion==='VERIFICADO',
      descripcion:u.descripcion,foto:u.foto_perfil_url,...await this.publicReviews('v.destinatario_id=$1',id)};
  }

  async adminList(user:Usuario) {
    this.requireAdmin(user);
    return this.db.query(`SELECT v.id_valoracion AS id,v.reserva_id,v.puntuacion,v.comentario,v.visible,v.motivo_ocultacion,
      a.nombres AS autor_nombres,a.apellidos AS autor_apellidos,d.nombres AS destinatario_nombres,d.apellidos AS destinatario_apellidos,p.titulo
      FROM valoraciones v JOIN usuarios a ON a.id_usuario=v.autor_id JOIN usuarios d ON d.id_usuario=v.destinatario_id
      JOIN reservas r ON r.id_reserva=v.reserva_id JOIN solicitudes_arriendo s ON s.id_solicitud=r.solicitud_id
      JOIN publicaciones p ON p.id_publicacion=s.publicacion_id ORDER BY v.visible DESC,v.id_valoracion`);
  }

  async hide(id:string,user:Usuario,body:{motivo?:unknown}) {
    this.requireAdmin(user);
    if(typeof body?.motivo!=='string'||body.motivo.trim().length<8||body.motivo.length>500)
      throw new BadRequestException('Ingresa un motivo de entre 8 y 500 caracteres');
    const motivo=body.motivo.trim();
    return this.db.transaction(async manager=>{
      const [first]=await manager.query('SELECT reserva_id FROM valoraciones WHERE id_valoracion=$1',[id]);
      if(!first)throw new NotFoundException('Valoración no encontrada');
      await manager.query('SELECT id_reserva FROM reservas WHERE id_reserva=$1 FOR UPDATE',[first.reserva_id]);
      const [v]=await manager.query('SELECT reserva_id,autor_id,visible FROM valoraciones WHERE id_valoracion=$1',[id]);
      if(!v)throw new NotFoundException('Valoración no encontrada');
      if(!v.visible)throw new ConflictException('La valoración ya está oculta');
      await manager.query('UPDATE valoraciones SET visible=FALSE,motivo_ocultacion=$2 WHERE id_valoracion=$1',[id,motivo]);
      await manager.query(`INSERT INTO auditoria_acciones(actor_id,entidad,identificador_objeto,accion,detalle)
        VALUES ($1,'valoraciones',$2,'OCULTAR_VALORACION',$3::jsonb)`,[user.id,id,JSON.stringify({reservaId:v.reserva_id,autorId:v.autor_id,motivo})]);
      return {id,visible:false};
    });
  }
}
