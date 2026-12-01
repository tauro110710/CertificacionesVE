import React from 'react';
import {
  CheckCircle2,
  Clock,
  FileEdit,
  XCircle,
  AlertTriangle,
  Archive,
} from 'lucide-react';
import {
  CertificationStatus,
  DocumentVerificationStatus,
  FeePaymentStatus,
  CERTIFICATION_STATUS_LABELS,
  FEE_STATUS_LABELS,
} from '../types';

export const CertStatusText: React.FC<{ status: CertificationStatus }> = ({ status }) => {
  const map: Record<
    CertificationStatus,
    { colorVar: string; Icon: React.FC<{ className?: string }> }
  > = {
    emitida: { colorVar: 'var(--status-ok)', Icon: CheckCircle2 },
    en_revision: { colorVar: 'var(--status-warn)', Icon: Clock },
    borrador: { colorVar: 'var(--status-neutral)', Icon: FileEdit },
    anulada: { colorVar: 'var(--status-err)', Icon: XCircle },
  };
  // Un estado heredado o corrupto no debe tumbar toda la interfaz.
  const { colorVar, Icon } = map[status] ?? map.borrador;
  return (
    <span
      style={{ color: colorVar }}
      className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{CERTIFICATION_STATUS_LABELS[status] ?? status}</span>
    </span>
  );
};

export const FeeStatusText: React.FC<{ status: FeePaymentStatus }> = ({ status }) => {
  const map: Record<
    FeePaymentStatus,
    { colorVar: string; Icon: React.FC<{ className?: string }> }
  > = {
    pagado: { colorVar: 'var(--status-ok)', Icon: CheckCircle2 },
    parcial: { colorVar: 'var(--status-warn)', Icon: Clock },
    pendiente: { colorVar: 'var(--status-err)', Icon: AlertTriangle },
    exonerado: { colorVar: 'var(--status-neutral)', Icon: Archive },
  };
  const { colorVar, Icon } = map[status] ?? map.pendiente;
  return (
    <span
      style={{ color: colorVar }}
      className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{FEE_STATUS_LABELS[status] ?? status}</span>
    </span>
  );
};

export const DocVerifyText: React.FC<{ status: DocumentVerificationStatus }> = ({ status }) => {
  const map: Record<
    DocumentVerificationStatus,
    { label: string; colorVar: string; Icon: React.FC<{ className?: string }> }
  > = {
    verificado: { label: 'Verificado', colorVar: 'var(--status-ok)', Icon: CheckCircle2 },
    pendiente: { label: 'Pendiente', colorVar: 'var(--status-warn)', Icon: Clock },
    observado: { label: 'Observado', colorVar: 'var(--status-err)', Icon: AlertTriangle },
  };
  const { label, colorVar, Icon } = map[status];
  return (
    <span
      style={{ color: colorVar }}
      className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
};
