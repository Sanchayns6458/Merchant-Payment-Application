import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiResponseDto } from '../../utils/dto/ApiResponse.dto.js';
import { PageMetaDto } from '../../utils/dto/PageMeta.dto.js';
import type { AuthUser } from '../Users.repository.js';
import { UserStatus } from '../entities/User.entity.js';

const name = z.string().trim().min(1).max(100);
export const contactNumber = z
  .string()
  .trim()
  .max(32)
  .regex(
    /^\+?[0-9 ()-]{6,32}$/,
    'Use digits, spaces, dashes or brackets, with an optional leading +',
  );

export const createUserSchema = z.strictObject({
  firstName: name,
  lastName: name,
  email: z.email().max(100),
  contactNumber: contactNumber.nullable().default(null),
  role: z.string().max(32),
  password: z.string().min(12).max(128),
});
export type CreateUserDto = z.infer<typeof createUserSchema>;

// password has its own endpoint; status here also needs users.status.manage, roleId needs users.role.manage
export const updateUserSchema = z
  .strictObject({
    firstName: name.optional(),
    lastName: name.optional(),
    contactNumber: contactNumber.nullable().optional(),
    status: z.enum(UserStatus).optional(),
    roleId: z.uuid().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, 'Send at least one field');
export type UpdateUserDto = z.infer<typeof updateUserSchema>;

export const listUsersQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  role: z.string().max(32).optional(),
  status: z.enum(UserStatus).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});
export type ListUsersQueryDto = z.infer<typeof listUsersQuerySchema>;

export class UserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Sam' })
  firstName!: string;

  @ApiProperty({ example: 'Sales' })
  lastName!: string;

  @ApiProperty({ example: 'sam.sales@merchant-demo.test' })
  email!: string;

  @ApiProperty({ example: '+1-555-0114', nullable: true, type: String })
  contactNumber!: string | null;

  @ApiProperty({ example: 'SALES' })
  role!: string;

  @ApiProperty({ enum: UserStatus, example: UserStatus.Active })
  status!: UserStatus;

  @ApiProperty({
    isArray: true,
    type: String,
    example: ['applications.request', 'applications.view'],
    description:
      'Exactly what the role was granted; a .manage handle covers its whole area',
  })
  permissions!: string[];
}

export class UserResponseDto extends ApiResponseDto {
  @ApiProperty({ type: UserDto })
  data!: UserDto;
}

export class UserPageResponseDto extends ApiResponseDto {
  @ApiProperty({ type: [UserDto] })
  data!: UserDto[];

  @ApiProperty({ type: PageMetaDto })
  meta!: PageMetaDto;
}

// a Set doesn't survive JSON.stringify, so permissions go out as a sorted array
export function toUserDto(user: AuthUser): UserDto {
  return { ...user, permissions: [...user.permissions].sort() };
}
