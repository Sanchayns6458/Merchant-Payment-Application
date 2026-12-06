import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { UsersModule } from '../users/Users.module.js';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';
import { AuthController } from './Auth.controller.js';
import { CredentialsService } from './Credentials.service.js';
import { JwtAuth } from './JwtAuth.provider.js';
import { PermissionPolicy } from './Permission.policy.js';

@Module({
  imports: [
    UsersModule,
    // only the login route uses ThrottlerGuard: 5 attempts per minute per IP
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 5 }],
      errorMessage: ConstantMessageService.messages.auth.tooManyAttempts,
    }),
  ],
  controllers: [AuthController],
  providers: [CredentialsService, JwtAuth, PermissionPolicy],
})
export class AuthModule {}
