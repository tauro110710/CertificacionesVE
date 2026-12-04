export type PersonType = 'natural' | 'juridica';

export type ClientStatus = 'activo' | 'archivado';

export interface Client {
  id: string;
  personType: PersonType;
  taxId: string; // Cédula o RIF
  name: string; // Nombre completo o Razón social
  tradeName?: string;
  legalRepresentative?: string;
  legalRepId?: string;
  activity: string; // Profesión u objeto social
  address: string;
  phone: string;
  email: string;
  status: ClientStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExchangeRate {
  id: string;
  date: string; // YYYY-MM-DD
  usdToVes: number;
  source: 'BCV Oficial' | 'Referencial' | 'Manual';
  notes?: string;
}

export type CurrencyCode = 'USD' | 'VES';

export type ConversionRule =
  | 'transaction_date'
  | 'period_end'
  | 'issuance_date'
  | 'weighted_average'
  | 'manual';

export interface IncomeLineItem {
  id: string;
  periodLabel: string;
  date: string; // YYYY-MM-DD
  concept: string;
  originalCurrency: CurrencyCode;
  originalAmount: number;
  appliedRate: number;
  rateDate: string;
  usdEquivalent: number;
  vesEquivalent: number;
  deductionAmount: number; // En misma moneda original
  deductionUsd: number;
  deductionVes: number;
}

export type SupportingDocType =
  | 'Estado de Cuenta Bancario'
  | 'Factura Emitida'
  | 'Contrato de Arrendamiento'
  | 'Declaración ISLR'
  | 'Declaración IVA'
  | 'Recibo de Pago / Nómina'
  | 'Comprobante de Retención'
  | 'Contrato de Servicios Profesionales'
  | 'Libro de Ventas / Ingresos'
  | 'Otro Documento Probatorio';

export type DocumentVerificationStatus = 'verificado' | 'pendiente' | 'observado';

export interface SupportingDocument {
  id: string;
  docType: SupportingDocType;
  referenceNumber: string;
  issueDate: string;
  issuer: string;
  currency: CurrencyCode;
  amount: number;
  status: DocumentVerificationStatus;
  notes: string;
}

export type CertificationType =
  | 'ingresos_personales'
  | 'ingresos_comerciales'
  | 'honorarios_profesionales'
  | 'ingresos_alquiler'
  | 'promedio_mensual';

export type CertificationStatus = 'borrador' | 'en_revision' | 'emitida' | 'anulada';

export type FeePaymentStatus = 'pendiente' | 'parcial' | 'pagado' | 'exonerado';

export type PaymentMethod =
  | 'Transferencia Bancaria'
  | 'Pago Móvil'
  | 'Zelle'
  | 'Efectivo USD'
  | 'Efectivo VES'
  | 'Otro';

export interface FeePayment {
  id: string;
  date: string;
  amountUsd: number;
  amountVes: number;
  rateUsed: number;
  method: PaymentMethod;
  reference: string;
  notes: string;
}

export interface FeeRecord {
  agreedAmountUsd: number;
  agreedAmountVes: number;
  billingCurrency: CurrencyCode;
  paymentStatus: FeePaymentStatus;
  payments: FeePayment[];
}

export interface Certification {
  id: string;
  certificateNumber: string | null; // Asignado al emitir: ej. CERT-2026-0001
  draftCode: string; // ej. BORR-0014
  verificationCode: string; // Código único para QR y verificación
  clientId: string;
  type: CertificationType;
  /** Código del catálogo ampliado; vacío para el flujo clásico de ingresos. */
  catalogCode?: string;
  /** Datos estructurados del encargo, persistidos junto al expediente en SQLite. */
  catalogData?: Record<string, unknown>;
  status: CertificationStatus;
  title: string;
  normativeRef: string;
  recipient: string;
  city: string;
  issuanceDate: string; // YYYY-MM-DD
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  monthsCount: number;
  conversionRule: ConversionRule;
  referenceRateDate: string;
  appliedSummaryRate: number;
  incomeItems: IncomeLineItem[];
  totalGrossUsd: number;
  totalGrossVes: number;
  totalDeductionsUsd: number;
  totalDeductionsVes: number;
  totalNetUsd: number;
  totalNetVes: number;
  monthlyAverageUsd: number;
  monthlyAverageVes: number;
  supportingDocuments: SupportingDocument[];
  draftBodyText: string;
  closingClause: string;
  observations: string;
  includeSignature: boolean;
  includeStamp: boolean;
  fee: FeeRecord;
  reprintCount: number;
  issuedAt: string | null;
  annulledAt?: string | null;
  annulledReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CertificationTemplate {
  id: string;
  type: CertificationType;
  name: string;
  normativeRef: string;
  headerTitle: string;
  bodyTemplate: string;
  closingClause: string;
  isDefault: boolean;
  updatedAt: string;
}

export interface StampConfig {
  shape: 'circular' | 'rectangular';
  inkColor: string;
  topText: string;
  centerText: string;
  bottomText: string;
  customStampDataUrl: string;
}

export interface FirmSettings {
  firmName: string;
  firmRif: string;
  accountantName: string;
  cpcNumber: string;
  inpreNumber: string;
  specialty: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  numberPrefix: string;
  nextSequence: number;
  numberPadding: number;
  signatureDataUrl: string;
  stampConfig: StampConfig;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  action: string;
  entityType: 'certificacion' | 'cliente' | 'tasa' | 'plantilla' | 'honorario' | 'configuracion';
  entityId: string;
  entityLabel: string;
  actor: string;
  details: string;
}

export interface AuthAccount {
  username: string;
  passwordHash: string; // scrypt salt:hash stored exclusively on server
  displayName: string;
  updatedAt: string;
}

export interface AuthUser {
  username: string;
  displayName: string;
}

export interface AuthStatus {
  configured: boolean;
  envManaged: boolean;
  authenticated: boolean;
  user: AuthUser | null;
}

export interface AppDatabase {
  clients: Client[];
  certifications: Certification[];
  rates: ExchangeRate[];
  templates: CertificationTemplate[];
  settings: FirmSettings;
  auditLogs: AuditEntry[];
  authAccount?: AuthAccount;
}

export const CERTIFICATION_TYPE_LABELS: Record<CertificationType, string> = {
  ingresos_personales: 'Ingresos Personales',
  ingresos_comerciales: 'Ingresos Comerciales',
  honorarios_profesionales: 'Honorarios Profesionales',
  ingresos_alquiler: 'Ingresos por Alquiler',
  promedio_mensual: 'Promedio Mensual de Ingresos',
};

export const CERTIFICATION_STATUS_LABELS: Record<CertificationStatus, string> = {
  borrador: 'Borrador',
  en_revision: 'En Revisión',
  emitida: 'Emitida',
  anulada: 'Anulada',
};

export const CONVERSION_RULE_LABELS: Record<ConversionRule, string> = {
  transaction_date: 'Tasa BCV a la fecha de cada cobro / período',
  period_end: 'Tasa BCV al cierre del período certificado',
  issuance_date: 'Tasa BCV a la fecha de emisión',
  weighted_average: 'Tasa promedio ponderada del período',
  manual: 'Tasa manual específica por renglón',
};

export const SUPPORTING_DOC_TYPES: SupportingDocType[] = [
  'Estado de Cuenta Bancario',
  'Factura Emitida',
  'Contrato de Arrendamiento',
  'Declaración ISLR',
  'Declaración IVA',
  'Recibo de Pago / Nómina',
  'Comprobante de Retención',
  'Contrato de Servicios Profesionales',
  'Libro de Ventas / Ingresos',
  'Otro Documento Probatorio',
];

export const FEE_STATUS_LABELS: Record<FeePaymentStatus, string> = {
  pendiente: 'Pendiente',
  parcial: 'Abono Parcial',
  pagado: 'Pagado',
  exonerado: 'Exonerado',
};
