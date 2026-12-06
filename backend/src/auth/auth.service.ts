import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { RegisterDto, LoginDto } from './dto/auth.dto';
import { RoleName } from '../users/entities/role.entity';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  async register(registerDto: RegisterDto) {
    const existingUser = await this.usersService.findByEmail(registerDto.email);
    if (existingUser) {
      throw new BadRequestException('El correo ya está registrado');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(registerDto.password, salt);

    const user = await this.usersService.create({
      email: registerDto.email,
      passwordHash,
      nombres: registerDto.firstName,
      apellidos: registerDto.lastName,
      rut: registerDto.rut,
      telefono: registerDto.phone,
      genero: registerDto.gender,
      nacionalidad: registerDto.nationality || 'Chilena',
      fechaNacimiento: registerDto.birthDate || '1995-01-01',
      terminosAceptadosEn: new Date(),
    });

    const roles = (user.usuarioRoles || [])
      .map((ur) => ur.rol?.nombre)
      .filter(Boolean);
    const primaryRole = roles[0] || RoleName.CLIENTE;
    const payload = { sub: user.id, email: user.email, roles };

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.nombres,
        lastName: user.apellidos,
        role: primaryRole,
        roles,
        kycStatus: user.estadoVerificacion,
      },
      accessToken: await this.jwtService.signAsync(payload),
    };
  }

  async login(loginDto: LoginDto) {
    const user = await this.usersService.findByEmail(loginDto.email);
    if (!user) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const isMatch = await bcrypt.compare(loginDto.password, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const roles = (user.usuarioRoles || [])
      .map((ur) => ur.rol?.nombre)
      .filter(Boolean);
    const primaryRole = roles.includes(RoleName.ADMINISTRADOR)
      ? RoleName.ADMINISTRADOR
      : roles.includes(RoleName.PROPIETARIO)
        ? RoleName.PROPIETARIO
        : RoleName.CLIENTE;
    const payload = { sub: user.id, email: user.email, roles };

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.nombres,
        lastName: user.apellidos,
        role: primaryRole,
        roles,
        kycStatus: user.estadoVerificacion,
      },
      accessToken: await this.jwtService.signAsync(payload),
    };
  }
}
