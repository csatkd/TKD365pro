import { createHmac } from 'node:crypto';

export const PASSWORD_RECOVERY_RESPONSE = {
  success: true,
  message: 'Si les informations correspondent à un compte, un lien de réinitialisation sera envoyé à son adresse enregistrée.',
} as const;

type NormalizedIdentifier =
  | { kind: 'tkd'; value: string }
  | { kind: 'email'; value: string }
  | { kind: 'invalid'; value: string };

export interface PasswordRecoveryRateLimitKeys {
  ip: string;
  identifier: string;
}

export interface PasswordRecoveryDependencies {
  checkRateLimit: (keys: PasswordRecoveryRateLimitKeys) => Promise<boolean>;
  findEmailByTkdCode: (code: string) => Promise<string | null>;
  sendResetLink: (email: string) => Promise<void>;
  onFailure?: (stage: 'rate_limit' | 'profile_lookup' | 'email_delivery', code?: string) => void;
}

function hmac(secret: string, purpose: string, value: string): string {
  return createHmac('sha256', secret).update(`${purpose}:${value}`).digest('hex');
}

export function normalizePasswordRecoveryIdentifier(input: unknown): NormalizedIdentifier {
  const value = typeof input === 'string' ? input.trim() : '';
  if (/^TKD-\d{4}$/i.test(value)) {
    return { kind: 'tkd', value: value.toUpperCase() };
  }

  const normalizedEmail = value.toLowerCase();
  if (
    normalizedEmail.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
  ) {
    return { kind: 'email', value: normalizedEmail };
  }

  return { kind: 'invalid', value: normalizedEmail.slice(0, 254) };
}

export function createPasswordRecoveryRateLimitKeys(
  secret: string,
  clientAddress: string,
  identifier: NormalizedIdentifier,
): PasswordRecoveryRateLimitKeys {
  return {
    ip: hmac(secret, 'password-recovery-ip', clientAddress || 'unknown'),
    identifier: hmac(secret, 'password-recovery-identifier', `${identifier.kind}:${identifier.value}`),
  };
}

function createDecoyEmail(secret: string, identifierKey: string): string {
  return `recovery-${hmac(secret, 'password-recovery-decoy', identifierKey).slice(0, 32)}@example.invalid`;
}

function notifyFailure(
  callback: PasswordRecoveryDependencies['onFailure'],
  stage: 'rate_limit' | 'profile_lookup' | 'email_delivery',
  error: unknown,
): void {
  try {
    // Only the short error code: messages can contain hosts, addresses or identifiers.
    const code = (error as { code?: unknown } | null)?.code;
    callback?.(stage, typeof code === 'string' ? code : undefined);
  } catch {
    // Monitoring must never make the public recovery response account-specific.
  }
}

/**
 * Always returns the same public result and always requests one recovery email.
 * Unknown, malformed, limited, or failed TKD lookups use a reserved decoy address.
 */
export async function processPasswordRecoveryRequest(
  input: unknown,
  clientAddress: string,
  secret: string,
  dependencies: PasswordRecoveryDependencies,
): Promise<typeof PASSWORD_RECOVERY_RESPONSE> {
  const identifier = normalizePasswordRecoveryIdentifier(input);
  const keys = createPasswordRecoveryRateLimitKeys(secret, clientAddress, identifier);

  let allowed = false;
  let limiterFailed = false;
  try {
    allowed = await dependencies.checkRateLimit(keys);
  } catch (error) {
    limiterFailed = true;
    notifyFailure(dependencies.onFailure, 'rate_limit', error);
  }

  let targetEmail: string | null = null;
  // A typed email stays usable during a limiter outage: the public Auth endpoint already accepts it
  // directly and applies its own limits. TKD lookups stay closed.
  if ((allowed || limiterFailed) && identifier.kind === 'email') {
    targetEmail = identifier.value;
  } else if (allowed && identifier.kind === 'tkd') {
    try {
      const candidate = await dependencies.findEmailByTkdCode(identifier.value);
      if (candidate) {
        const normalizedCandidate = normalizePasswordRecoveryIdentifier(candidate);
        if (normalizedCandidate.kind === 'email') targetEmail = normalizedCandidate.value;
      }
    } catch (error) {
      notifyFailure(dependencies.onFailure, 'profile_lookup', error);
    }
  }

  try {
    await dependencies.sendResetLink(targetEmail ?? createDecoyEmail(secret, keys.identifier));
  } catch (error) {
    notifyFailure(dependencies.onFailure, 'email_delivery', error);
  }

  return PASSWORD_RECOVERY_RESPONSE;
}
