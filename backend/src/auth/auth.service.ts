import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { RegisterDto, LoginDto } from './dto/auth.dto';
import { AccountStatus, Usuario } from '../users/entities/user.entity';
import { RoleName } from '../users/entities/role.entity';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  async register(registerDto: RegisterDto) {
    const email = registerDto.email.trim().toLowerCase();
    const rut = this.normalizarRut(registerDto.rut);
    const today = new Date();
    const limit = new Date(Date.UTC(today.getUTCFullYear() - 18, today.getUTCMonth(), today.getUTCDate()));
    if (new Date(registerDto.birthDate + 'T00:00:00Z') > limit) {
      throw new BadRequestException('Debes tener al menos 18 años');
    }
    if (!registerDto.firstName.trim() || !registerDto.lastName.trim() || !registerDto.nationality.trim()) {
      throw new BadRequestException('Completa los datos obligatorios');
    }
    if (Buffer.byteLength(registerDto.password, 'utf8') > 72) {
      throw new BadRequestException('La contraseña excede el máximo de 72 bytes');
    }
    const existingUser = await this.usersService.findByEmail(email);
    if (existingUser) {
      throw new BadRequestException('El correo ya está registrado');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(registerDto.password, salt);

    const user = await this.usersService.create({
      email,
      passwordHash,
      nombres: registerDto.firstName.trim(),
      apellidos: registerDto.lastName.trim(),
      rut,
      telefono: registerDto.phone,
      genero: registerDto.gender,
      nacionalidad: registerDto.nationality.trim(),
      fechaNacimiento: registerDto.birthDate,
      terminosAceptadosEn: new Date(),
    });

    return this.issueSession(user);
  }

  async login(loginDto: LoginDto) {
    const user = await this.usersService.findByEmail(loginDto.email.trim().toLowerCase());
    if (!user || (user.estadoCuenta !== AccountStatus.ACTIVA && user.estadoCuenta !== AccountStatus.SUSPENDIDA) ||
        (user.estadoCuenta === AccountStatus.SUSPENDIDA && user.usuarioRoles?.some(r => r.rol?.nombre === RoleName.ADMINISTRADOR))) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const isMatch = await bcrypt.compare(loginDto.password, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    return this.issueSession(user);
  }

  public publicUser(user: Usuario) {
    const roles = (user.usuarioRoles || []).map((ur) => ur.rol?.nombre).filter(Boolean);
    const role = roles.includes(RoleName.ADMINISTRADOR)
      ? RoleName.ADMINISTRADOR
      : roles.includes(RoleName.PROPIETARIO) ? RoleName.PROPIETARIO : RoleName.CLIENTE;
    return {
      id: user.id,
      email: user.email,
      firstName: user.nombres,
      lastName: user.apellidos,
      role,
      roles,
      kycStatus: user.estadoVerificacion,
      fotoPerfil: user.perfil?.fotoPerfilUrl ?? null,
      estadoCuenta: user.estadoCuenta,
    };
  }

  private async issueSession(user: Usuario) {
    const info = this.publicUser(user);
    return {
      user: info,
      accessToken: await this.jwtService.signAsync({ sub: user.id, email: user.email, roles: info.roles }),
    };
  }

  private normalizarRut(value: string): string {
    const match = value.trim().replace(/[.\s]/g, '').toUpperCase().match(/^([1-9]\d{0,7})-?([\dK])$/);
    if (!match) throw new BadRequestException('RUT inválido');
    let sum = 0, factor = 2;
    for (let i = match[1].length - 1; i >= 0; i--) {
      sum += Number(match[1][i]) * factor;
      factor = factor === 7 ? 2 : factor + 1;
    }
    const remainder = 11 - sum % 11;
    const dv = remainder === 11 ? '0' : remainder === 10 ? 'K' : String(remainder);
    if (match[2] !== dv) throw new BadRequestException('RUT inválido');
    return match[1] + '-' + dv;
  }
}
