import {
  Check,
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
import type { AuditableType } from '../auditableTypes.js';

export enum ActorType {
  User = 'USER',
  System = 'SYSTEM',
}

// Append-only: a trigger from the migration refuses UPDATE and DELETE.
// auditable_type + auditable_id can point at any table, so they carry no FK.
@Entity('audit_logs')
@Check(
  'CHK_audit_logs_auditable_type',
  `"auditable_type" IN ('merchant_application')`,
)
@Index('IDX_audit_logs_auditable', [
  'auditableType',
  'auditableId',
  'createdAt',
])
@Index('IDX_audit_logs_actor', ['actorId', 'createdAt'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_audit_logs' })
  id: string;

  // null when the worker acted
  @Column({ name: 'actor_id', type: 'uuid', nullable: true })
  actorId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'actor_id',
    foreignKeyConstraintName: 'FK_audit_logs_actor',
  })
  actor: Relation<User> | null;

  @Column({
    name: 'actor_type',
    type: 'enum',
    enum: ActorType,
    enumName: 'actor_type',
  })
  actorType: ActorType;

  @Column({ type: 'varchar', length: 64 })
  action: string;

  @Column({ name: 'auditable_type', type: 'varchar', length: 32 })
  auditableType: AuditableType;

  @Column({ name: 'auditable_id', type: 'uuid' })
  auditableId: string;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  metadata: Record<string, unknown>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
