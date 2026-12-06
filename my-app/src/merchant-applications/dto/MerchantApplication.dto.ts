import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';
import { contactNumber } from '../../users/dto/User.dto.js';
import { ConstantMessageService } from '../../utils/ConstantMessage.service.js';
import { ApiResponseDto } from '../../utils/dto/ApiResponse.dto.js';
import { PageMetaDto } from '../../utils/dto/PageMeta.dto.js';
import {
  ApplicationDecision,
  DecisionType,
} from '../entities/ApplicationDecision.entity.js';
import {
  ApplicationStatus,
  BusinessType,
  MerchantApplication,
  RiskStatus,
} from '../entities/MerchantApplication.entity.js';
import { RiskCheck, RiskCheckStatus } from '../entities/RiskCheck.entity.js';

const businessName = z.string().trim().min(1).max(200);

// amounts are in minor units (cents): 2500000 is 25,000.00
const applicationFields = {
  businessName,
  legalBusinessName: businessName,
  businessType: z.enum(BusinessType),
  ownerName: z.string().trim().min(1).max(200),
  ownerEmail: z.email().max(100),
  ownerPhone: contactNumber,
  currency: z.string().regex(/^[A-Z]{3}$/, 'Use an ISO 4217 code such as USD'),
  monthlyVolumeMinor: z.number().int().min(0).max(1e13),
  averageTicketMinor: z.number().int().min(1).max(1e11),
};

export const createApplicationSchema = z.strictObject(applicationFields);
export type CreateApplicationDto = z.infer<typeof createApplicationSchema>;

export const updateApplicationSchema = z
  .strictObject(applicationFields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Send at least one field');
export type UpdateApplicationDto = z.infer<typeof updateApplicationSchema>;

export const assignReviewerSchema = z.strictObject({ reviewerId: z.uuid() });
export type AssignReviewerDto = z.infer<typeof assignReviewerSchema>;

export const decideApplicationSchema = z
  .strictObject({
    decision: z.enum(DecisionType),
    note: z.string().trim().min(1).max(2000).optional(),
  })
  .refine(
    (body) =>
      body.decision === DecisionType.Approved || body.note !== undefined,
    {
      message:
        ConstantMessageService.messages.merchantApplications.noteRequired,
      path: ['note'],
    },
  );
export type DecideApplicationDto = z.infer<typeof decideApplicationSchema>;

export const listApplicationsQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(ApplicationStatus).optional(),
  riskStatus: z.enum(RiskStatus).optional(),
});
export type ListApplicationsQueryDto = z.infer<
  typeof listApplicationsQuerySchema
>;

export class MerchantApplicationDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Blue Fern Cafe' })
  businessName!: string;

  @ApiProperty({ example: 'Blue Fern Cafe Pty Ltd' })
  legalBusinessName!: string;

  @ApiProperty({ enum: BusinessType, example: BusinessType.PrivateCompany })
  businessType!: BusinessType;

  @ApiProperty({ example: 'Olive Owner' })
  ownerName!: string;

  @ApiProperty({ example: 'owner@example.test' })
  ownerEmail!: string;

  @ApiProperty({ example: '+1 555 0114' })
  ownerPhone!: string;

  @ApiProperty({ example: 'USD' })
  currency!: string;

  @ApiProperty({ example: 2500000, description: 'Minor units (cents)' })
  monthlyVolumeMinor!: number;

  @ApiProperty({ example: 1250, description: 'Minor units (cents)' })
  averageTicketMinor!: number;

  @ApiProperty({ enum: ApplicationStatus, example: ApplicationStatus.Draft })
  status!: ApplicationStatus;

  @ApiProperty({ enum: RiskStatus, example: RiskStatus.NotStarted })
  riskStatus!: RiskStatus;

  @ApiProperty({ example: 0, description: 'How many times it was submitted' })
  submissionNumber!: number;

  @ApiProperty({ format: 'uuid' })
  createdById!: string;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  assignedReviewerId!: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}

export class RiskCheckDto {
  @ApiProperty({ example: 1 })
  submissionNumber!: number;

  @ApiProperty({ enum: RiskCheckStatus })
  status!: RiskCheckStatus;

  @ApiProperty({ example: 54, nullable: true, type: Number })
  score!: number | null;

  @ApiProperty({ enum: RiskStatus, nullable: true })
  riskLevel!: RiskStatus | null;

  @ApiProperty({ type: [String], example: ['HIGH_MONTHLY_VOLUME'] })
  reasons!: string[];

  @ApiProperty({ example: 1 })
  attempts!: number;

  @ApiProperty({ nullable: true, type: Date })
  completedAt!: Date | null;
}

export class DecisionDto {
  @ApiProperty({ format: 'uuid' })
  reviewerId!: string;

  @ApiProperty({ enum: DecisionType })
  decision!: DecisionType;

  @ApiProperty({ nullable: true, type: String })
  note!: string | null;

  @ApiProperty()
  createdAt!: Date;
}

export class MerchantApplicationDetailDto extends MerchantApplicationDto {
  @ApiProperty({ type: [RiskCheckDto] })
  riskChecks!: RiskCheckDto[];

  @ApiProperty({ type: [DecisionDto] })
  decisions!: DecisionDto[];
}

export class MerchantApplicationResponseDto extends ApiResponseDto {
  @ApiProperty({ type: MerchantApplicationDto })
  data!: MerchantApplicationDto;
}

export class MerchantApplicationDetailResponseDto extends ApiResponseDto {
  @ApiProperty({ type: MerchantApplicationDetailDto })
  data!: MerchantApplicationDetailDto;
}

export class MerchantApplicationPageResponseDto extends ApiResponseDto {
  @ApiProperty({ type: [MerchantApplicationDto] })
  data!: MerchantApplicationDto[];

  @ApiProperty({ type: PageMetaDto })
  meta!: PageMetaDto;
}

export function toApplicationDto(
  application: MerchantApplication,
): MerchantApplicationDto {
  return {
    id: application.id,
    businessName: application.businessName,
    legalBusinessName: application.legalBusinessName,
    businessType: application.businessType,
    ownerName: application.ownerName,
    ownerEmail: application.ownerEmail,
    ownerPhone: application.ownerPhone,
    currency: application.currency,
    monthlyVolumeMinor: application.monthlyVolumeMinor,
    averageTicketMinor: application.averageTicketMinor,
    status: application.status,
    riskStatus: application.riskStatus,
    submissionNumber: application.submissionNumber,
    createdById: application.createdById,
    assignedReviewerId: application.assignedReviewerId,
    createdAt: application.createdAt,
    updatedAt: application.updatedAt,
  };
}

export function toApplicationDetailDto(
  application: MerchantApplication,
): MerchantApplicationDetailDto {
  return {
    ...toApplicationDto(application),
    riskChecks: application.riskChecks.map((check: RiskCheck) => ({
      submissionNumber: check.submissionNumber,
      status: check.status,
      score: check.score,
      riskLevel: check.riskLevel,
      reasons: check.reasons,
      attempts: check.attempts,
      completedAt: check.completedAt,
    })),
    decisions: application.decisions.map((decision: ApplicationDecision) => ({
      reviewerId: decision.reviewerId,
      decision: decision.decision,
      note: decision.note,
      createdAt: decision.createdAt,
    })),
  };
}
