import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard, AllowSuspended } from '../auth/guards/jwt-auth.guard';
import { Usuario } from '../users/entities/user.entity';
import { ProfileService } from './profile.service';

@Controller('profile')
@UseGuards(JwtAuthGuard)
export class ProfileController {
  constructor(private readonly service: ProfileService) {}
  @Get('me')
  @AllowSuspended()
  me(@CurrentUser() user: Usuario) { return this.service.me(user); }
  @Patch('me')
  update(@CurrentUser() user: Usuario, @Body() body: unknown) { return this.service.update(user, body); }
}
