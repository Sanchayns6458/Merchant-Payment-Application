import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MailModule, SmtpTransport } from '@nestjs/mail';
import { TypeOrmModule } from '@nestjs/typeorm';
import { databaseConfig } from '../src/config/database.config.js';
import { type Env, envSchema } from '../src/config/env.validation.js';
import { queueConfig } from '../src/config/queue.config.js';
import { ConstantMessageService } from '../src/utils/ConstantMessage.service.js';
import { ApplicationMailModule } from './application-mail/ApplicationMail.module.js';
import { RiskReviewModule } from './risk-review/RiskReview.module.js';
import { UserMailModule } from './user-mail/UserMail.module.js';

// Same config, database and Redis as the API, plus SMTP; no HTTP, no auth.
// Global like AppModule, so every module here can inject ConstantMessageService.
@Global()
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: databaseConfig,
    }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: queueConfig,
    }),
    MailModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        transport: new SmtpTransport({
          url: config.get('SMTP_URL', { infer: true }),
          startTls: config.get('SMTP_STARTTLS', { infer: true }),
        }),
        from: config.get('MAIL_FROM', { infer: true }),
        // BullMQ already retries the whole job with backoff; retrying inside it too would multiply attempts
        retry: false,
      }),
    }),
    UserMailModule,
    RiskReviewModule,
    ApplicationMailModule,
  ],
  providers: [ConstantMessageService],
  exports: [ConstantMessageService],
})
export class WorkerModule {}
