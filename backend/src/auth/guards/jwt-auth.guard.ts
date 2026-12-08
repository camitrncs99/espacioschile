import { Injectable, ExecutionContext, ForbiddenException, SetMetadata } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AccountStatus, Usuario } from '../../users/entities/user.entity';
import { RoleName } from '../../users/entities/role.entity';

const SUSPENDED_ACCESS = 'espacioschile:allow-suspended';
export const AllowSuspended = () => SetMetadata(SUSPENDED_ACCESS, true);

// Denegación por defecto. Solo lectura de compromisos propios y soporte se habilitan expresamente.
export function enforceAccountAccess(user: Usuario, allowSuspended: boolean) {
  if (user.estadoCuenta === AccountStatus.ACTIVA) return;
  if (user.estadoCuenta === AccountStatus.SUSPENDIDA && allowSuspended &&
      !user.usuarioRoles?.some(r => r.rol?.nombre === RoleName.ADMINISTRADOR)) return;
  throw new ForbiddenException('Cuenta suspendida: puedes consultar compromisos existentes y contactar soporte.');
}

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser = any>(err: any, user: any, info: any, context: ExecutionContext, status?: any): TUser {
    const account = super.handleRequest(err,user,info,context,status) as Usuario;
    enforceAccountAccess(account, Reflect.getMetadata(SUSPENDED_ACCESS, context.getHandler()) === true);
    return account as TUser;
  }
}
