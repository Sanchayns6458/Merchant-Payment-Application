import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiResponseDto } from '../../utils/dto/ApiResponse.dto.js';
import type { Permission } from '../entities/Permission.entity.js';

// strict: a body with "handle" is a 400, because code checks handles and they never change
export const updatePermissionSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
});
export type UpdatePermissionDto = z.infer<typeof updatePermissionSchema>;

export class PermissionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'roles.view' })
  handle!: string;

  @ApiProperty({ example: 'View role' })
  name!: string;
}

export class PermissionDetailDto extends PermissionDto {
  @ApiProperty({
    example: ['ADMIN'],
    description: 'Roles granted this permission directly',
  })
  roles!: string[];
}

export class PermissionResponseDto extends ApiResponseDto {
  @ApiProperty({ type: PermissionDto })
  data!: PermissionDto;
}

export class PermissionDetailResponseDto extends ApiResponseDto {
  @ApiProperty({ type: PermissionDetailDto })
  data!: PermissionDetailDto;
}

export class PermissionListResponseDto extends ApiResponseDto {
  @ApiProperty({ type: [PermissionDto] })
  data!: PermissionDto[];
}

export const toPermissionDto = ({
  id,
  handle,
  name,
}: Permission): PermissionDto => ({
  id,
  handle,
  name,
});
