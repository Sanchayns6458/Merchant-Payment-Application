import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
} from 'typeorm';
import {
  MerchantApplication,
  RiskStatus,
} from './MerchantApplication.entity.js';

export enum RiskCheckStatus {
  Pending = 'PENDING',
  Completed = 'COMPLETED',
  Failed = 'FAILED',
}

// One row per submission: the unique key is what keeps a retried job from checking twice
@Entity('risk_checks')
@Unique('UQ_risk_checks_submission', ['applicationId', 'submissionNumber'])
export class RiskCheck {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_risk_checks',
  })
  id: string;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId: string;

  @ManyToOne(
    () => MerchantApplication,
    (application) => application.riskChecks,
    {
      nullable: false,
      onDelete: 'CASCADE',
    },
  )
  @JoinColumn({
    name: 'application_id',
    foreignKeyConstraintName: 'FK_risk_checks_application',
  })
  application: Relation<MerchantApplication>;

  @Column({ name: 'submission_number', type: 'int' })
  submissionNumber: number;

  @Column({
    type: 'enum',
    enum: RiskCheckStatus,
    enumName: 'risk_check_status',
    default: RiskCheckStatus.Pending,
  })
  status: RiskCheckStatus;

  @Column({ type: 'varchar', length: 50 })
  provider: string;

  @Column({
    name: 'provider_reference',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  providerReference: string | null;

  @Column({ type: 'smallint', nullable: true })
  score: number | null;

  @Column({
    name: 'risk_level',
    type: 'enum',
    enum: RiskStatus,
    enumName: 'risk_status',
    nullable: true,
  })
  riskLevel: RiskStatus | null;

  // the provider's reason codes only, never personal data
  @Column({ type: 'jsonb', default: () => "'[]'" })
  reasons: string[];

  @Column({ type: 'smallint', default: 0 })
  attempts: number;

  @Column({ name: 'last_error', type: 'text', nullable: true })
  lastError: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt: Date | null;
}
