import crypto from 'node:crypto';

export type LicensePayload = {
  v: number;
  type?: string;
  productCode: string;
  installationId?: string;
  installationHash?: string;
  expiresAt?: string;
  offlineUntil?: string | null;
  perpetualOffline?: boolean;
};

const LICENSE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAkNC8TZ9SDh7yrqoVw2uxPXfTHxY91g5yv1q3OCRM6oE=
-----END PUBLIC KEY-----`;

export function verifyLicenseToken(
  token: string | null,
  expectedProductCode = 'CERTIFICACIONESVE_DESKTOP'
): LicensePayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  try {
    const payloadBytes = Buffer.from(parts[0], 'base64url');
    const signature = Buffer.from(parts[1], 'base64url');
    if (!crypto.verify(null, payloadBytes, crypto.createPublicKey(LICENSE_PUBLIC_KEY), signature)) return null;
    const payload = JSON.parse(payloadBytes.toString('utf8')) as LicensePayload;
    if (payload.v !== 1 || payload.productCode !== expectedProductCode) return null;
    return payload;
  } catch {
    return null;
  }
}

export function trialInstallationHash(installationId: string): string {
  return crypto.createHash('sha256')
    .update('CERTIFICACIONESVE_TRIAL_V1:')
    .update(installationId)
    .digest('hex');
}
