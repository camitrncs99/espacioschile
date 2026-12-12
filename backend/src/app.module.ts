import { TributaryController } from './tributary/tributary.controller';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { SpacesModule } from './spaces/spaces.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { BookingsModule } from './bookings/bookings.module';
import { TransactionsModule } from './transactions/transactions.module';
import { KycModule } from './kyc/kyc.module';
import { SupportModule } from './support/support.module';
import { AdminModule } from './admin/admin.module';
import { ReviewsModule } from './reviews/reviews.module';
import { ProfileModule } from './profile/profile.module';
import { ALL_ENTITIES } from './database/entities';
import { databaseSsl } from './database/connection-security';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DB_HOST || '127.0.0.1',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      username: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || 'postgrespassword',
      database: process.env.DB_NAME || 'espacioschile_db',
      entities: ALL_ENTITIES,
      synchronize: false,
      migrationsRun: false,
      dropSchema: false,
      ssl: databaseSsl(),
    }),
    SpacesModule,
    UsersModule,
    AuthModule,
    BookingsModule,
    TransactionsModule,
    SupportModule,
    KycModule,
    AdminModule,
    ReviewsModule,
    ProfileModule,
  ],
  controllers: [AppController, TributaryController],
  providers: [AppService],
})
export class AppModule {}
