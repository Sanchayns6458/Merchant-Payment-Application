import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, Public, TokenService } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { UserResponseDto, toUserDto } from '../users/dto/User.dto.js';
import type { AuthUser } from '../users/Users.repository.js';
import { ConstantMessageService } from '../utils/ConstantMessage.service.js';
import { ApiErrors } from '../utils/ApiErrors.decorator.js';
import { CredentialsService } from './Credentials.service.js';
import {
  type LoginDto,
  LoginResponseDto,
  loginSchema,
} from './dto/Login.dto.js';

const { auth, common } = ConstantMessageService.messages;

@ApiTags(auth.tag)
@Controller('auth')
export class AuthController {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly tokens: TokenService,
  ) {}

  @Post('login')
  @Public()
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @ApiOperation({ summary: auth.loginSummary })
  @ApiOkResponse({ description: auth.loginOkResponse, type: LoginResponseDto })
  @ApiErrors(
    [400, 'email: Invalid email address'],
    [401, auth.invalidCredentials],
    [429, auth.tooManyAttempts],
  )
  async login(
    @Body({ schema: loginSchema }) body: LoginDto,
  ): Promise<LoginResponseDto> {
    const user = await this.credentials.verify(body.email, body.password);
    if (!user) throw new UnauthorizedException(auth.invalidCredentials);

    const { accessToken, expiresIn } = await this.tokens.issue(user.id, {
      method: 'password',
    });
    return {
      status: true,
      message: auth.loginSuccess,
      data: { accessToken, tokenType: 'Bearer', expiresIn },
    };
  }

  @Get('me')
  @Can.Anyone()
  @ApiBearerAuth()
  @ApiOperation({ summary: auth.meSummary })
  @ApiOkResponse({ description: auth.meOkResponse, type: UserResponseDto })
  @ApiErrors(401)
  me(@CurrentUser() user: AuthUser): UserResponseDto {
    return { status: true, message: common.success, data: toUserDto(user) };
  }
}
