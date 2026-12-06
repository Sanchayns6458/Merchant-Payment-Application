import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { MailModule } from '@nestjs/mail';
import { envSchema } from './config/env.validation.js';
import { databaseConfig } from './config/database.config.js';
import { queueConfig } from './config/queue.config.js';
import { mailConfig } from './config/mail.config.js';
import { ConstantMessageService } from './utils/ConstantMessage.service.js';
import { HealthCheckModule } from './health-check/HealthCheck.module.js';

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
    HealthCheckModule,
  ],
  providers: [ConstantMessageService],
  exports: [ConstantMessageService],
})
export class AppModule {}
