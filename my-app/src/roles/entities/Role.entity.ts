import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { RolePermission } from './RolePermission.entity.js';

export enum RoleStatus {
  Active = 'ACTIVE',
  Inactive = 'INACTIVE',
}

@Entity('roles')
@Unique('UQ_roles_name', ['name'])
export class Role {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_roles' })
  id: string;

  @Column({ type: 'varchar', length: 32 })
  name: string;

  // an inactive role grants its users no permissions
  @Column({
    type: 'enum',
    enum: RoleStatus,
    enumName: 'role_status',
    default: RoleStatus.Active,
  })
  status: RoleStatus;

  @OneToMany(() => RolePermission, (rolePermission) => rolePermission.role)
  rolePermissions: Relation<RolePermission[]>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
