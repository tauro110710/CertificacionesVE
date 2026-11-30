import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AppDatabase, Certification, Client, FirmSettings } from '../src/types';

/** Directorio temporal único por prueba; se elimina con removeTempDir(). */
export function makeTempDir(prefix = 'certificaciones-ve-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function removeTempDir(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true });
}

export function makeClient(overrides: Partial<Client> = {}): Client {
  const now = '2026-11-20T10:00:00.000Z';
  return {
    id: `cli-${Math.random().toString(16).slice(2, 10)}`,
    personType: 'natural',
    taxId: 'V-11.111.111',
    name: 'Cliente de Prueba',
    tradeName: '',
    legalRepresentative: '',
    legalRepId: '',
    activity: 'Actividad de prueba',
    address: 'Caracas',
    phone: '',
    email: '',
    status: 'activo',
    notes: '',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function makeCertification(overrides: Partial<Certification> = {}): Certification {
  const now = '2026-11-20T10:00:00.000Z';
  return {
    id: `cert-${Math.random().toString(16).slice(2, 10)}`,
    certificateNumber: null,
    draftCode: 'BORR-0001',
    verificationCode: `AT-2026-${Math.random().toString(16).slice(2, 6).toUpperCase()}`,
    clientId: 'cli-01',
    type: 'ingresos_personales',
    status: 'borrador',
    title: 'Certificación de Ingresos',
    normativeRef: 'NIEA 4410',
    recipient: 'Banco de prueba',
    city: 'Caracas',
    issuanceDate: '2026-11-20',
    periodStart: '2026-01-01',
    periodEnd: '2026-10-31',
    monthsCount: 10,
    conversionRule: 'transaction_date',
    referenceRateDate: '2026-11-20',
    appliedSummaryRate: 40,
    incomeItems: [],
    totalGrossUsd: 1000,
    totalGrossVes: 40000,
    totalDeductionsUsd: 0,
    totalDeductionsVes: 0,
    totalNetUsd: 1000,
    totalNetVes: 40000,
    monthlyAverageUsd: 100,
    monthlyAverageVes: 4000,
    supportingDocuments: [],
    draftBodyText: '',
    closingClause: '',
    observations: 'Observación interna que no debe publicarse.',
    includeSignature: true,
    includeStamp: true,
    fee: {
      agreedAmountUsd: 100,
      agreedAmountVes: 4000,
      billingCurrency: 'USD',
      paymentStatus: 'pendiente',
      payments: [],
    },
    reprintCount: 0,
    issuedAt: null,
    annulledAt: null,
    annulledReason: '',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function makeLegacyFixture(): AppDatabase {
  return {
    settings: {
      firmName: 'Firma Legada, C.A.',
      firmRif: 'J-12345678-9',
      accountantName: 'Lcdo. Legado',
      cpcNumber: 'CPC 1.111',
      inpreNumber: 'INPRE 2.222',
      specialty: 'Contador Público Colegiado',
      city: 'Maracaibo',
      address: 'Av. Bella Vista',
      phone: '+58 261-000-0000',
      email: 'legado@example.com',
      numberPrefix: 'CERT',
      nextSequence: 9,
      numberPadding: 4,
      signatureDataUrl: '',
      stampConfig: {
        shape: 'circular',
        inkColor: '#1e3a8a',
        topText: 'CONTADOR PÚBLICO',
        centerText: 'LEGADO',
        bottomText: 'CPC 1.111',
        customStampDataUrl: '',
      },
    } as FirmSettings,
    clients: [
      makeClient({ id: 'cli-legado-1', name: 'Cliente Legado Uno', taxId: 'V-1.000.001' }),
      makeClient({
        id: 'cli-legado-2',
        name: 'Cliente Legado Dos',
        taxId: 'J-2.000.002',
        personType: 'juridica',
      }),
    ],
    certifications: [
      makeCertification({
        id: 'cert-legado-1',
        clientId: 'cli-legado-1',
        draftCode: 'BORR-0042',
        verificationCode: 'AT-2025-AAAA-BBBB',
        certificateNumber: 'CERT-2025-0007',
        status: 'emitida',
        issuedAt: '2025-12-01T12:00:00.000Z',
      }),
    ],
    rates: [
      { id: 'r-2025-12-01', date: '2025-12-01', usdToVes: 100.5, source: 'BCV Oficial', notes: '' },
      { id: 'r-2025-11-01', date: '2025-11-01', usdToVes: 99.25, source: 'Referencial', notes: '' },
    ],
    templates: [
      {
        id: 'tpl-legado',
        type: 'ingresos_personales',
        name: 'Plantilla Legada',
        normativeRef: 'NIEA 4410',
        headerTitle: 'CERTIFICACIÓN DE INGRESOS',
        bodyTemplate: 'Cuerpo de prueba {{CLIENTE_NOMBRE}}',
        closingClause: 'Cierre de prueba',
        isDefault: false,
        updatedAt: '2025-12-01T12:00:00.000Z',
      },
    ],
    auditLogs: [
      {
        id: 'aud-legado-1',
        timestamp: '2025-12-01T12:00:00.000Z',
        action: 'Importación Legada',
        entityType: 'configuracion',
        entityId: 'legacy',
        entityLabel: 'legacy',
        actor: 'Sistema anterior',
        details: 'Registro de auditoría heredado.',
      },
    ],
    authAccount: {
      username: 'contador-legado',
      passwordHash: 'salt:hash',
      displayName: 'Contador Legado',
      updatedAt: '2025-12-01T12:00:00.000Z',
    },
  };
}
