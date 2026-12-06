import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { User } from '../../users/entities/User.entity.js';
import { MerchantApplication } from './MerchantApplication.entity.js';

export enum DecisionType {
  Approved = 'APPROVED',
  Rejected = 'REJECTED',
  InfoRequested = 'INFO_REQUESTED',
}

@Entity('application_decisions')
@Index('IDX_application_decisions_application', ['applicationId', 'createdAt'])
export class ApplicationDecision {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_application_decisions',
  })
  id: string;

  @Column({ name: 'application_id', type: 'uuid' })
  applicationId: string;

  @ManyToOne(
    () => MerchantApplication,
    (application) => application.decisions,
    {
      nullable: false,
      onDelete: 'CASCADE',
    },
  )
  @JoinColumn({
    name: 'application_id',
    foreignKeyConstraintName: 'FK_application_decisions_application',
  })
  application: Relation<MerchantApplication>;

  @Column({ name: 'reviewer_id', type: 'uuid' })
  reviewerId: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'reviewer_id',
    foreignKeyConstraintName: 'FK_application_decisions_reviewer',
  })
  reviewer: Relation<User>;

  @Column({ type: 'enum', enum: DecisionType, enumName: 'decision_type' })
  decision: DecisionType;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
