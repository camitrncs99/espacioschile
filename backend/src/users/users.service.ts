import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Usuario } from './entities/user.entity';
import { Rol, RoleName } from './entities/role.entity';
import { UsuarioRol } from './entities/user-role.entity';
import { Perfil } from './entities/profile.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(Usuario)
    private readonly usersRepository: Repository<Usuario>,
    @InjectRepository(Rol)
    private readonly rolesRepository: Repository<Rol>,
    @InjectRepository(UsuarioRol)
    private readonly userRolesRepository: Repository<UsuarioRol>,
    @InjectRepository(Perfil)
    private readonly profilesRepository: Repository<Perfil>,
  ) {}

  async findByEmail(email: string): Promise<Usuario | null> {
    return await this.usersRepository.findOne({
      where: { email },
      relations: ['usuarioRoles', 'usuarioRoles.rol', 'perfil'],
    });
  }

  async findById(id: string): Promise<Usuario | null> {
    return await this.usersRepository.findOne({
      where: { id },
      relations: ['usuarioRoles', 'usuarioRoles.rol', 'perfil'],
    });
  }

  async create(userData: {
    email: string;
    passwordHash: string;
    nombres: string;
    apellidos: string;
    rut: string;
    telefono?: string;
    genero?: string;
    nacionalidad: string;
    fechaNacimiento: string;
    terminosAceptadosEn: Date;
  }): Promise<Usuario> {
    const newUser = this.usersRepository.create(userData);
    const savedUser = await this.usersRepository.save(newUser);

    const clientRole = await this.rolesRepository.findOne({
      where: { nombre: RoleName.CLIENTE },
    });
    if (clientRole) {
      const userRole = this.userRolesRepository.create({
        usuarioId: savedUser.id,
        rolId: clientRole.id,
      });
      await this.userRolesRepository.save(userRole);
    }

    const profile = this.profilesRepository.create({
      usuarioId: savedUser.id,
    });
    await this.profilesRepository.save(profile);

    return (await this.findById(savedUser.id)) as Usuario;
  }
}
