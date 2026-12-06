import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { MailModule } from '@nestjs/mail';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { type Env, envSchema } from './config/env.validation.js';
import { databaseConfig } from './config/database.config.js';
import { queueConfig } from './config/queue.config.js';
import { mailConfig } from './config/mail.config.js';
import { ConstantMessageService } from './utils/ConstantMessage.service.js';
import { HealthCheckModule } from './health-check/HealthCheck.module.js';
import { AuthModule } from './auth/Auth.module.js';
import { UsersModule } from './users/Users.module.js';
import { RolesModule } from './roles/Roles.module.js';
import { PermissionsModule } from './permissions/Permissions.module.js';
import { MerchantApplicationsModule } from './merchant-applications/MerchantApplications.module.js';

// Global, so the providers it exports can be injected in every module
@Global()
@Module({
  imports: [
    // Loads .env and validates it; ConfigService then serves the parsed values
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: databaseConfig,
    }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: queueConfig,
    }),
    // Provides Mailer everywhere; locally the mail lands in Mailpit
    MailModule.forRootAsync({
      inject: [ConfigService],
      useFactory: mailConfig,
    }),
    // Every route needs a valid token unless marked @Public()
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        accessToken: {
          key: config.get('JWT_SECRET', { infer: true }),
          ttl: config.get('JWT_EXPIRES_IN', { infer: true }),
        },
        // refresh tokens need a store table; clients sign in again after an hour
        refreshToken: false,
      }),
    }),
    // Must come after AuthenticationModule: its guard reads the user that one sets.
    // Denies any route that declares no @Can()/@RequirePermission()
    AuthorizationModule.forRoot(),
    HealthCheckModule,
    PermissionsModule,
    RolesModule,
    UsersModule,
    MerchantApplicationsModule,
    AuthModule,
  ],
  providers: [ConstantMessageService],
  exports: [ConstantMessageService],
})
export class AppModule {}
