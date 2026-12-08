import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Usuario } from '../users/entities/user.entity';
import { dashboardReport } from './dashboard-report';
import { userDirectory, userDetail, changeAccountStatus } from './user-directory';
import { auditReport, configuration, bookingOverview } from './audit-report';

@Controller('admin')
@UseGuards(JwtAuthGuard)
export class AdminController {
  constructor(private readonly dataSource: DataSource) {}

  @Get('dashboard')
  dashboard(@CurrentUser() user: Usuario) {
    return dashboardReport(this.dataSource.manager,user);
  }
  @Get('users')
  users(@CurrentUser() user: Usuario) { return userDirectory(this.dataSource.manager,user); }

  @Get('users/:id')
  detail(@CurrentUser() user: Usuario,@Param('id',ParseUUIDPipe) id:string) { return userDetail(this.dataSource.manager,user,id); }

  @Patch('users/:id/status')
  changeStatus(@CurrentUser() user:Usuario,@Param('id',ParseUUIDPipe) id:string,@Body() body:{estado?:unknown;motivo?:unknown}) {
    return changeAccountStatus(this.dataSource.manager,user,id,body);
  }

  @Get('audit')
  audit(@CurrentUser() user:Usuario,@Query() query:Record<string,unknown>) { return auditReport(this.dataSource.manager,user,query); }

  @Get('configuration')
  settings(@CurrentUser() user:Usuario) { return configuration(this.dataSource.manager,user); }

  @Get('operations')
  operations(@CurrentUser() user:Usuario,@Query() query:Record<string,unknown>) { return bookingOverview(this.dataSource.manager,user,query); }
}
