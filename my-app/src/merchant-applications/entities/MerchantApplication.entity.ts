import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/User.entity.js';
import { bigintColumn } from '../../utils/bigintTransformer.js';
import { ApplicationDecision } from './ApplicationDecision.entity.js';
import { RiskCheck } from './RiskCheck.entity.js';

export enum BusinessType {
  SoleProprietor = 'SOLE_PROPRIETOR',
  Partnership = 'PARTNERSHIP',
  PrivateCompany = 'PRIVATE_COMPANY',
  PublicCompany = 'PUBLIC_COMPANY',
  NonProfit = 'NON_PROFIT',
}

export enum ApplicationStatus {
  Draft = 'DRAFT',
  Submitted = 'SUBMITTED',
  InReview = 'IN_REVIEW',
  InfoRequested = 'INFO_REQUESTED',
  Approved = 'APPROVED',
  Rejected = 'REJECTED',
}

export enum RiskStatus {
  NotStarted = 'NOT_STARTED',
  Pending = 'PENDING',
  Low = 'LOW',
  Medium = 'MEDIUM',
  High = 'HIGH',
  Failed = 'FAILED',
}

@Entity('merchant_applications')
@Check(
  'CHK_merchant_applications_monthly_volume',
  '"monthly_volume_minor" >= 0',
)
@Check('CHK_merchant_applications_average_ticket', '"average_ticket_minor" > 0')
@Check('CHK_merchant_applications_currency', `"currency" ~ '^[A-Z]{3}$'`)
// created_at DESC, which TypeORM can't express; both are created by the migration
@Index('IDX_merchant_applications_creator', { synchronize: false })
@Index('IDX_merchant_applications_status', { synchronize: false })
@Index('IDX_merchant_applications_reviewer', ['assignedReviewerId', 'status'])
export class MerchantApplication {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_merchant_applications',
  })
  id: string;

  @Column({ name: 'business_name', type: 'varchar', length: 200 })
  businessName: string;

  @Column({ name: 'legal_business_name', type: 'varchar', length: 200 })
  legalBusinessName: string;

  @Column({
    name: 'business_type',
    type: 'enum',
    enum: BusinessType,
    enumName: 'business_type',
  })
  businessType: BusinessType;

  @Column({ name: 'owner_name', type: 'varchar', length: 200 })
  ownerName: string;

  @Column({ name: 'owner_email', type: 'varchar', length: 100 })
  ownerEmail: string;

  @Column({ name: 'owner_phone', type: 'varchar', length: 32 })
  ownerPhone: string;

  @Column({ type: 'char', length: 3 })
  currency: string;

  @Column({
    name: 'monthly_volume_minor',
    type: 'bigint',
    transformer: bigintColumn,
  })
  monthlyVolumeMinor: number;

  @Column({
    name: 'average_ticket_minor',
    type: 'bigint',
    transformer: bigintColumn,
  })
  averageTicketMinor: number;

  @Column({
    type: 'enum',
    enum: ApplicationStatus,
    enumName: 'application_status',
    default: ApplicationStatus.Draft,
  })
  status: ApplicationStatus;

  @Column({
    name: 'risk_status',
    type: 'enum',
    enum: RiskStatus,
    enumName: 'risk_status',
    default: RiskStatus.NotStarted,
  })
  riskStatus: RiskStatus;

  // 0 while a draft; every submit adds one, and the risk check is keyed on it
  @Column({ name: 'submission_number', type: 'int', default: 0 })
  submissionNumber: number;

  @Column({ name: 'created_by_id', type: 'uuid' })
  createdById: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'created_by_id',
    foreignKeyConstraintName: 'FK_merchant_applications_creator',
  })
  createdBy: Relation<User>;

  @Column({ name: 'assigned_reviewer_id', type: 'uuid', nullable: true })
  assignedReviewerId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'assigned_reviewer_id',
    foreignKeyConstraintName: 'FK_merchant_applications_reviewer',
  })
  assignedReviewer: Relation<User> | null;

  @OneToMany(() => RiskCheck, (riskCheck) => riskCheck.application)
  riskChecks: Relation<RiskCheck[]>;

  @OneToMany(() => ApplicationDecision, (decision) => decision.application)
  decisions: Relation<ApplicationDecision[]>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
