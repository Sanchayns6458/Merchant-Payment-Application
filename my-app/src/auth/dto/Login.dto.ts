import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiResponseDto } from '../../utils/dto/ApiResponse.dto.js';

// No strength rules here: those belong where passwords are set, not where they're checked
export const loginSchema = z.object({
  email: z.email().max(100),
  password: z.string().min(1).max(128),
});

export type LoginDto = z.infer<typeof loginSchema>;

export class AccessTokenDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIs...' })
  accessToken!: string;

  @ApiProperty({ example: 'Bearer' })
  tokenType!: 'Bearer';

  @ApiProperty({
    example: 3600,
    description: 'Seconds until the token expires',
  })
  expiresIn!: number;
}

export class LoginResponseDto extends ApiResponseDto {
  @ApiProperty({ type: AccessTokenDto })
  data!: AccessTokenDto;
}
