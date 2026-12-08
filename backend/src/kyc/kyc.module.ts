import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { KycController } from './kyc.controller';

@Module({ imports: [AuthModule], controllers: [KycController] })
export class KycModule {}
