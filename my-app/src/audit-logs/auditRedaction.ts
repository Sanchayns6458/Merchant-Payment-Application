// Audit metadata is kept forever, so personal data is masked and secrets never get in
const SECRET_KEY = /password|token|secret/i;

const MASKS: Record<string, (value: string) => string> = {
  ownerEmail: (email) => {
    const [local, domain] = email.split('@');
    return `${local.slice(0, 1)}***@${domain}`;
  },
  ownerPhone: (phone) => `***${phone.replace(/\D/g, '').slice(-4)}`,
};

export function redactAuditMetadata(
  metadata: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(metadata)
      .filter(([key]) => !SECRET_KEY.test(key))
      .map(([key, value]) => [key, redactValue(key, value)]),
  );
}

function redactValue(key: string, value: unknown): unknown {
  const mask = MASKS[key];
  if (mask && typeof value === 'string') return mask(value);
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return value;
  }
  // a { from, to } change pair under a masked key is masked on both sides
  if (mask) {
    return Object.fromEntries(
      Object.entries(value).map(([side, sideValue]) => [
        side,
        typeof sideValue === 'string' ? mask(sideValue) : sideValue,
      ]),
    );
  }
  return redactAuditMetadata(value as Record<string, unknown>);
}
