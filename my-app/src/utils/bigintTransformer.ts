import type { ValueTransformer } from 'typeorm';

// Postgres returns bigint as a string; amounts here stay far below Number.MAX_SAFE_INTEGER
export const bigintColumn: ValueTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};
