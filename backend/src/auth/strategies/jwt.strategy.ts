import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '../../users/users.service';
import { AccountStatus } from '../../users/entities/user.entity';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly usersService: UsersService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || 'claveSecretaEspaciosChile2026',
    });
  }

  async validate(payload: { sub: string; email: string; roles?: string[] }) {
    const user = await this.usersService.findById(payload.sub);
    if (!user || ![AccountStatus.ACTIVA, AccountStatus.SUSPENDIDA].includes(user.estadoCuenta)) {
      throw new UnauthorizedException('Token no válido o usuario inactivo');
    }
    return user;
  }
}
