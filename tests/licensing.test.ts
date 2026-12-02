import test from 'node:test';
import assert from 'node:assert/strict';
import { trialInstallationHash, verifyLicenseToken } from '../server/licensing.ts';

const SIGNED_TRIAL =
  'eyJ2IjoxLCJ0eXBlIjoidHJpYWwiLCJwcm9kdWN0Q29kZSI6IkNFUlRJRklDQUNJT05FU1ZFX0RFU0tUT1AiLCJpbnN0YWxsYXRpb25IYXNoIjoidGVzdC1pbnN0YWxsYXRpb24taGFzaCIsInN0YXJ0ZWRCYXQiOiIyMDI2LTEyLTAxVDAwOjAwOjAwLjAwMFoiLCJleHBpcmVzQXQiOiIyMDI2LTEyLTAzVDAwOjAwOjAwLjAwMFoifQ.yxFasuYuqU0WcvuDOg-1sustlCxx06oP4OIquZj4TuOdJj3ujNJDhO5dgZLyOcRz_OfaAFV5ZzYB8qgY6SwyBw';

test('verifica una firma Ed25519 válida emitida para CertificacionesVE', () => {
  const payload = verifyLicenseToken(SIGNED_TRIAL);
  assert.ok(payload);
  assert.equal(payload.productCode, 'CERTIFICACIONESVE_DESKTOP');
  assert.equal(payload.type, 'trial');
  assert.equal(payload.installationHash, 'test-installation-hash');
});

test('rechaza tokens alterados, firmas incorrectas y productos diferentes', () => {
  const [body, signature] = SIGNED_TRIAL.split('.');
  const alteredBody = Buffer.from(JSON.stringify({
    v: 1,
    type: 'trial',
    productCode: 'CERTIFICACIONESVE_DESKTOP',
    installationHash: 'forged',
    expiresAt: '2035-01-01T00:00:00.000Z',
  })).toString('base64url');
  assert.equal(verifyLicenseToken(`${alteredBody}.${signature}`), null);
  assert.equal(verifyLicenseToken(`${body}.invalid-signature`), null);
  assert.equal(verifyLicenseToken(SIGNED_TRIAL, 'SIFER360_DESKTOP'), null);
  assert.equal(verifyLicenseToken(null), null);
});

test('el hash de instalación de prueba es determinista y no expone el identificador', () => {
  const one = trialInstallationHash('installation-123456789');
  const two = trialInstallationHash('installation-123456789');
  const other = trialInstallationHash('installation-987654321');
  assert.equal(one, two);
  assert.notEqual(one, other);
  assert.equal(one.length, 64);
  assert.equal(one.includes('installation-123456789'), false);
});
