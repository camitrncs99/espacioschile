import { Injectable, ConflictException, InternalServerErrorException } from '@nestjs/common';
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
    try {
      const id = await this.usersRepository.manager.transaction(async (manager) => {
        const users = manager.getRepository(Usuario);
        const roles = manager.getRepository(Rol);
        const clientRole = await roles.findOne({ where: { nombre: RoleName.CLIENTE } });
        if (!clientRole) throw new InternalServerErrorException('No existe el rol de cliente');
        const saved = await users.save(users.create(userData));
        await manager.save(UsuarioRol, { usuarioId: saved.id, rolId: clientRole.id });
        await manager.save(Perfil, { usuarioId: saved.id });
        return saved.id;
      });
      return (await this.findById(id)) as Usuario;
    } catch (error) {
      if (error?.code === '23505') throw new ConflictException('El correo o RUT ya está registrado');
      throw error;
    }
  }
}
