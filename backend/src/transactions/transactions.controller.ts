import { Controller, Get, Post, Body, UseGuards, All, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { TransactionsService } from './transactions.service';
import { InitiateTransactionDto } from './dto/transaction.dto';
import { JwtAuthGuard, AllowSuspended } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';

@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactionsService:TransactionsService) {}
  @Get('owner')
  @AllowSuspended()
  @UseGuards(JwtAuthGuard)
  listOwner(@CurrentUser() user:User){
    return this.transactionsService.listOwnerPayments(user);
  }
  @Get('admin')
  @UseGuards(JwtAuthGuard)
  listAdmin(@CurrentUser() user:User){
    return this.transactionsService.listAdminPayments(user);
  }
  @Post('initiate')
  @UseGuards(JwtAuthGuard)
  async initiate(@Body() dto:InitiateTransactionDto,@CurrentUser() user:User){
    return this.transactionsService.initiate(dto,user);
  }
  @All('return')
  async callback(@Req() req:Request,@Res() res:Response){
    // Retorno del navegador desde Webpay. El backend valida directamente con el SDK.
    const values={...req.query,...req.body};
    const token=typeof values.token_ws==='string'?values.token_ws:values.TBK_TOKEN;
    const aborted=typeof values.token_ws!=='string'||Boolean(values.TBK_TOKEN);
    let result='error';
    try{result=await this.transactionsService.callback(token,aborted);}catch{ /* No exponer tokens ni datos de pago. */ }
    const front=process.env.WEBPAY_FRONTEND_URL||'http://127.0.0.1:5500/cliente/mi-actividad.html';
    const url=new URL(front);url.searchParams.set('webpay',result);
    return res.redirect(303,url.toString());
  }
}
