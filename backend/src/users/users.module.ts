import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersService } from './users.service';
import { Usuario } from './entities/user.entity';
import { Rol } from './entities/role.entity';
import { UsuarioRol } from './entities/user-role.entity';
import { Perfil } from './entities/profile.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Usuario, Rol, UsuarioRol, Perfil])],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
