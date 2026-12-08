import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Usuario } from '../users/entities/user.entity';
import { ReviewsService } from './reviews.service';

@Controller('reviews')
export class ReviewsController {
  constructor(private readonly service:ReviewsService){}
  @Get('space/:id')
  space(@Param('id',ParseUUIDPipe) id:string){return this.service.space(id)}
  @Get('profile/:id')
  profile(@Param('id',ParseUUIDPipe) id:string){return this.service.profile(id)}
  @Get('reservation/:id')
  @UseGuards(JwtAuthGuard)
  mine(@Param('id',ParseUUIDPipe) id:string,@CurrentUser() user:Usuario){return this.service.mine(id,user)}
  @Post('reservation/:id')
  @UseGuards(JwtAuthGuard)
  create(@Param('id',ParseUUIDPipe) id:string,@CurrentUser() user:Usuario,@Body() body:{puntuacion?:unknown;comentario?:unknown}){return this.service.save(id,user,body,false)}
  @Patch('reservation/:id')
  @UseGuards(JwtAuthGuard)
  update(@Param('id',ParseUUIDPipe) id:string,@CurrentUser() user:Usuario,@Body() body:{puntuacion?:unknown;comentario?:unknown}){return this.service.save(id,user,body,true)}
  @Delete('reservation/:id')
  @UseGuards(JwtAuthGuard)
  remove(@Param('id',ParseUUIDPipe) id:string,@CurrentUser() user:Usuario){return this.service.remove(id,user)}
  @Get('admin')
  @UseGuards(JwtAuthGuard)
  admin(@CurrentUser() user:Usuario){return this.service.adminList(user)}
  @Patch('admin/:id/hide')
  @UseGuards(JwtAuthGuard)
  hide(@Param('id',ParseUUIDPipe) id:string,@CurrentUser() user:Usuario,@Body() body:{motivo?:unknown}){return this.service.hide(id,user,body)}
}
