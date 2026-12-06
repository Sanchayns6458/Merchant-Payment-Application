import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { PermissionDto } from '../../permissions/dto/Permission.dto.js';
import { ApiResponseDto } from '../../utils/dto/ApiResponse.dto.js';
import { RoleStatus } from '../entities/Role.entity.js';

const roleName = z
  .string()
  .regex(
    /^[A-Z][A-Z_]{1,31}$/,
    'Use 2 to 32 uppercase letters or underscores, like COMPLIANCE',
  );

const permissionHandles = z
  .array(z.string().max(100))
  .max(100)
  .refine(
    (handles) => new Set(handles).size === handles.length,
    'Each permission once',
  );

export const createRoleSchema = z.strictObject({
  name: roleName,
  permissions: permissionHandles.default([]),
});
export type CreateRoleDto = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = z
  .strictObject({
    name: roleName.optional(),
    status: z.enum(RoleStatus).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, 'Send at least one field');
export type UpdateRoleDto = z.infer<typeof updateRoleSchema>;

// adds to what the role already has; DELETE /roles/:id/permissions/:permissionId removes one
export const assignRolePermissionsSchema = z.strictObject({
  permissionIds: z
    .array(z.uuid())
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, 'Each permission once'),
});
export type AssignRolePermissionsDto = z.infer<
  typeof assignRolePermissionsSchema
>;

export class RoleSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'SALES' })
  name!: string;

  @ApiProperty({ enum: RoleStatus, example: RoleStatus.Active })
  status!: RoleStatus;

  @ApiProperty({ example: 4 })
  permissionCount!: number;

  @ApiProperty({ example: 2 })
  userCount!: number;
}

export class RoleDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'SALES' })
  name!: string;

  @ApiProperty({ enum: RoleStatus, example: RoleStatus.Active })
  status!: RoleStatus;

  @ApiProperty({ type: [PermissionDto] })
  permissions!: PermissionDto[];
}

export class RoleListResponseDto extends ApiResponseDto {
  @ApiProperty({ type: [RoleSummaryDto] })
  data!: RoleSummaryDto[];
}

export class RoleResponseDto extends ApiResponseDto {
  @ApiProperty({ type: RoleDto })
  data!: RoleDto;
}
