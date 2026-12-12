import { Controller, Get, Post, Put, Patch, Delete, Body, Param, Query, UseGuards, ParseUUIDPipe } from '@nestjs/common';
import { SpacesService } from './spaces.service';
import { SearchSpacesDto } from './dto/search-spaces.dto';
import { CreateSpaceDto } from './dto/create-space.dto';
import { EditSpaceDto } from './dto/edit-space.dto';
import { JwtAuthGuard, AllowSuspended } from '../auth/guards/jwt-auth.guard';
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

  @Post('geocode')
  @UseGuards(JwtAuthGuard)
  geocode(@Body() body: {addressStreet:string;commune:string;region:string;consent?:boolean}, @CurrentUser() user:User) {
    return this.spacesService.previewLocation(body,user);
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
  @AllowSuspended()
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
    @Body() body: { estado: string; motivo?: string; version?: string },
    @CurrentUser() user: User,
  ) {
    return this.spacesService.moderate(id, body, user);
  }

  @Get(':id/edit')
  @UseGuards(JwtAuthGuard)
  editDetails(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.spacesService.editDetails(id, user);
  }

  @Put(':id/edit')
  @UseGuards(JwtAuthGuard)
  editPublication(@Param('id', ParseUUIDPipe) id: string, @Body() body: EditSpaceDto, @CurrentUser() user: User) {
    return this.spacesService.editPublication(id, body, user);
  }

  @Get(':id/availability')
  @AllowSuspended()
  @UseGuards(JwtAuthGuard)
  availability(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.spacesService.availability(id, user);
  }

  @Put(':id/availability')
  @UseGuards(JwtAuthGuard)
  updateHabitual(@Param('id', ParseUUIDPipe) id: string, @Body() body: { rules: unknown }, @CurrentUser() user: User) {
    return this.spacesService.updateHabitual(id, body, user);
  }

  @Post(':id/blocks')
  @UseGuards(JwtAuthGuard)
  block(@Param('id', ParseUUIDPipe) id: string, @Body() body: { startDate: string; endDate: string; reason?: string }, @CurrentUser() user: User) {
    return this.spacesService.createBlock(id, body, user);
  }

  @Delete(':id/blocks/:blockId')
  @UseGuards(JwtAuthGuard)
  unblock(@Param('id', ParseUUIDPipe) id: string, @Param('blockId', ParseUUIDPipe) blockId: string, @CurrentUser() user: User) {
    return this.spacesService.removeBlock(id, blockId, user);
  }

  @Get(':id')
  async getSpaceById(@Param('id') id: string) {
    return await this.spacesService.findPublic(id);
  }
}