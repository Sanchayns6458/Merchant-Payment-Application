import {
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
} from 'typeorm';
import { Permission } from '../../permissions/entities/Permission.entity.js';
import { Role } from './Role.entity.js';

@Entity('role_permissions')
@Unique('UQ_role_permissions_role_permission', ['role', 'permission'])
@Index('IDX_role_permissions_permission', ['permission'])
export class RolePermission {
  @PrimaryGeneratedColumn('uuid', {
    primaryKeyConstraintName: 'PK_role_permissions',
  })
  id: string;

  @ManyToOne(() => Role, (role) => role.rolePermissions, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'role_id',
    foreignKeyConstraintName: 'FK_role_permissions_role',
  })
  role: Relation<Role>;

  @ManyToOne(() => Permission, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'permission_id',
    foreignKeyConstraintName: 'FK_role_permissions_permission',
  })
  permission: Permission;
}
