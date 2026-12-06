import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiResponseDto } from '../../utils/dto/ApiResponse.dto.js';
import { PageMetaDto } from '../../utils/dto/PageMeta.dto.js';
import { ActorType } from '../entities/AuditLog.entity.js';

export const auditLogsQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type AuditLogsQueryDto = z.infer<typeof auditLogsQuerySchema>;

export class AuditLogDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  actorId!: string | null;

  @ApiProperty({ enum: ActorType, example: ActorType.User })
  actorType!: ActorType;

  @ApiProperty({ example: 'application.submitted' })
  action!: string;

  @ApiProperty({ example: 'merchant_application' })
  auditableType!: string;

  @ApiProperty({ format: 'uuid' })
  auditableId!: string;

  @ApiProperty({
    type: Object,
    example: { submissionNumber: 1, fromStatus: 'DRAFT' },
    description: 'Details of the change; owner email and phone are masked',
  })
  metadata!: Record<string, unknown>;

  @ApiProperty()
  createdAt!: Date;
}

export class AuditLogPageResponseDto extends ApiResponseDto {
  @ApiProperty({ type: [AuditLogDto] })
  data!: AuditLogDto[];

  @ApiProperty({ type: PageMetaDto })
  meta!: PageMetaDto;
}
