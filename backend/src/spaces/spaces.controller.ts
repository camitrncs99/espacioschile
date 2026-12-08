import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards, ParseUUIDPipe } from '@nestjs/common';
import { SpacesService } from './spaces.service';
import { SearchSpacesDto } from './dto/search-spaces.dto';
import { CreateSpaceDto } from './dto/create-space.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';

@Controller('spaces')
export class SpacesController {
  constructor(private readonly spacesService: SpacesService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  async createSpace(
    @Body() createSpaceDto: CreateSpaceDto,
    @CurrentUser() user: User,
  ) {
    return await this.spacesService.create(createSpaceDto, user);
  }

  @Get()
  async getSpaces(@Query() searchDto: SearchSpacesDto) {
    return await this.spacesService.search(searchDto);
  }

  @Get('catalog')
  async catalog() {
    return this.spacesService.catalog();
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard)
  async mine(@CurrentUser() user: User) {
    return this.spacesService.listMine(user);
  }

  @Get('moderation')
  @UseGuards(JwtAuthGuard)
  async moderation(@CurrentUser() user: User) {
    return this.spacesService.listForModeration(user);
  }

  @Patch(':id/moderation')
  @UseGuards(JwtAuthGuard)
  async moderate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { estado: string; motivo?: string },
    @CurrentUser() user: User,
  ) {
    return this.spacesService.moderate(id, body, user);
  }

  @Get(':id')
  async getSpaceById(@Param('id') id: string) {
    return await this.spacesService.findPublic(id);
  }
}