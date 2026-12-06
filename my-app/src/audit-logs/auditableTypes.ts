// The tables an audit row can point at. The migration's CHK_audit_logs_auditable_type
// lists the same values, so add a type there in the same change.
export const AUDITABLE_TYPES = ['merchant_application'] as const;
export type AuditableType = (typeof AUDITABLE_TYPES)[number];
