import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  BriefcaseBusiness,
  Clock,
  DollarSign,
  Download,
  FilePlus2,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AppDatabase,
  AuthStatus,
  AuthUser,
  Certification,
  CertificationStatus,
  CertificationTemplate,
  CertificationType,
  Client,
  ExchangeRate,
  FeePayment,
  FirmSettings,
  CERTIFICATION_TYPE_LABELS,
} from './types';
import { formatRate, formatUSD, formatVES } from './utils/numberToWords';
import { compileTemplateText, findRateForDate, round2 } from './utils/calculations';
import { generateCertificationPdf } from './utils/pdfGenerator';
import {
  buildFccpvEmblemSvg,
  buildVenezuelanFlagWatermarkSvg,
} from './utils/fccpvEmblem';
import { CertStatusText, FeeStatusText } from './components/StatusIndicator';
import { CertificationWorkbench } from './components/CertificationWorkbench';
import { ClientsView } from './components/ClientsView';
import { RatesView, TemplatesView } from './components/RatesAndTemplatesView';
import { AuditLogView, FeesView, VerifyView } from './components/FeesAndAuditView';
import { FirmSettingsView } from './components/FirmSettingsView';
import { LoginView } from './components/LoginView';
import { ProfessionalServicesView } from './components/ProfessionalServicesView';
import { LicenseGate } from './components/LicenseGate';
import { TrialBanner } from './components/TrialBanner';
import { DatabaseMaintenance } from './components/DatabaseMaintenance';
import { ModuleHelp } from './components/ModuleHelp';

function initialsAvatar(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  const value = parts.map((part) => part[0]?.toUpperCase() ?? '').join('');
  return value || 'CP';
}

type NavSection =
  | 'resumen'
  | 'certificaciones'
  | 'clientes'
  | 'tasas'
  | 'honorarios'
  | 'plantillas'
  | 'verificar'
  | 'auditoria'
  | 'configuracion'
  | 'servicios';

const NAV_ITEMS: { id: NavSection; label: string; Icon: React.FC<{ className?: string }> }[] = [
  { id: 'resumen', label: 'Resumen', Icon: LayoutDashboard },
  { id: 'servicios', label: 'Servicios Profesionales', Icon: BriefcaseBusiness },
  { id: 'certificaciones', label: 'Certificaciones', Icon: FileText },
  { id: 'clientes', label: 'Clientes y Expedientes', Icon: Users },
  { id: 'tasas', label: 'Tasas BCV', Icon: RefreshCw },
  { id: 'honorarios', label: 'Honorarios', Icon: DollarSign },
  { id: 'plantillas', label: 'Plantillas', Icon: BookOpen },
  { id: 'verificar', label: 'Verificar Folio', Icon: ShieldCheck },
  { id: 'auditoria', label: 'Auditoría', Icon: ClipboardList },
  { id: 'configuracion', label: 'Firma y Despacho', Icon: Settings },
];

export default function App() {
  const [db, setDb] = useState<AppDatabase | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [licenseStatus, setLicenseStatus] = useState<{ allowed: boolean; mode: 'licensed' | 'trial' | 'expired' | 'none'; expiresAt: string | null } | null>(null);
  const [publicVerifyMode, setPublicVerifyMode] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeNav, setActiveNav] = useState<NavSection>('resumen');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [editingCert, setEditingCert] = useState<{ cert: Certification; isNew: boolean } | null>(
    null
  );

  const [certSearch, setCertSearch] = useState('');
  const [certStatusFilter, setCertStatusFilter] = useState<'all' | CertificationStatus>('all');
  const [certTypeFilter, setCertTypeFilter] = useState<'all' | CertificationType>('all');
  const [verifyParam, setVerifyParam] = useState('');

  const fccpvEmblemSvg = useMemo(() => buildFccpvEmblemSvg(), []);
  const venezuelaFlagSvg = useMemo(() => buildVenezuelanFlagWatermarkSvg(), []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', 'institutional');
  }, []);

  const fetchBootstrap = useCallback(async (token: string) => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch('/api/bootstrap', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.status === 401) {
        setAuthToken(null);
        setAuthUser(null);
        setDb(null);
        setAuthStatus((prev) => (prev ? { ...prev, authenticated: false, user: null } : prev));
        setLoading(false);
        return;
      }
      if (!r.ok) throw new Error('No se pudo cargar la base de datos.');
      const data = (await r.json()) as AppDatabase;
      setDb(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de conexión.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ver = params.get('verificar');
    if (ver) {
      setVerifyParam(ver);
      setActiveNav('verificar');
      setPublicVerifyMode(true);
    }

    Promise.all([fetch('/api/license/status'), fetch('/api/auth/status')])
      .then(async ([licenseResponse, authResponse]) => {
        if (!licenseResponse.ok) throw new Error('No se pudo comprobar la licencia del producto.');
        if (!authResponse.ok) throw new Error('No se pudo verificar el estado de acceso.');
        const license = await licenseResponse.json();
        const auth = await authResponse.json() as AuthStatus;
        setLicenseStatus(license);
        setAuthStatus(auth);
        setLoading(false);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Error de conexión.');
        setLicenseStatus({ allowed: false, mode: 'none', expiresAt: null });
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!licenseStatus?.allowed || licenseStatus.mode !== 'trial') return;
    const refresh = async () => {
      try {
        const response = await fetch('/api/license/status', { cache: 'no-store' });
        if (response.ok) setLicenseStatus(await response.json());
      } catch {
        // El servidor local conserva la última licencia firmada y permite operar offline.
      }
    };
    const timer = window.setInterval(refresh, 15000);
    return () => window.clearInterval(timer);
  }, [licenseStatus?.allowed, licenseStatus?.mode]);

  const authFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (authToken) {
        headers.set('Authorization', `Bearer ${authToken}`);
      }
      const resp = await fetch(url, { ...init, headers });
      if (resp.status === 401) {
        setAuthToken(null);
        setAuthUser(null);
        setDb(null);
        setEditingCert(null);
        setAuthStatus((prev) => (prev ? { ...prev, authenticated: false, user: null } : prev));
      }
      return resp;
    },
    [authToken]
  );

  const handleAuthenticated = async (token: string, user: AuthUser) => {
    setAuthToken(token);
    setAuthUser(user);
    setPublicVerifyMode(false);
    setAuthStatus({
      configured: true,
      envManaged: authStatus?.envManaged ?? false,
      authenticated: true,
      user,
    });
    await fetchBootstrap(token);
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
      });
    } catch {
      // Ignore network errors on logout
    }
    setAuthToken(null);
    setAuthUser(null);
    setDb(null);
    setEditingCert(null);
    setMobileMenuOpen(false);
    setAuthStatus((prev) =>
      prev
        ? { ...prev, configured: true, authenticated: false, user: null }
        : { configured: true, envManaged: false, authenticated: false, user: null }
    );
  };

  const latestRate = useMemo(() => {
    if (!db || db.rates.length === 0) return null;
    return [...db.rates].sort((a, b) => b.date.localeCompare(a.date))[0];
  }, [db]);

  const kpis = useMemo(() => {
    if (!db) return { issuedCount: 0, pendingCount: 0, totalCertifiedUsd: 0, receivableUsd: 0 };
    const issued = db.certifications.filter((c) => c.status === 'emitida');
    const pending = db.certifications.filter(
      (c) => c.status === 'borrador' || c.status === 'en_revision'
    );
    const totalCertifiedUsd = issued.reduce((acc, c) => acc + c.totalNetUsd, 0);
    const receivableUsd = db.certifications
      .filter((c) => c.status !== 'anulada' && c.fee.paymentStatus !== 'exonerado')
      .reduce((acc, c) => {
        const paid = c.fee.payments.reduce((s, p) => s + p.amountUsd, 0);
        return acc + Math.max(0, c.fee.agreedAmountUsd - paid);
      }, 0);
    return {
      issuedCount: issued.length,
      pendingCount: pending.length,
      totalCertifiedUsd: round2(totalCertifiedUsd),
      receivableUsd: round2(receivableUsd),
    };
  }, [db]);

  const overdueAlerts = useMemo(() => {
    if (!db) return [];
    const now = new Date();
    const todayMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const parseDayMs = (iso: string) => {
      const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
      if (!y || !m || !d) return NaN;
      return Date.UTC(y, m - 1, d);
    };

    const list: {
      cert: Certification;
      clientName: string;
      referenceDate: string;
      daysPending: number;
      remainingUsd: number;
      remainingVes: number;
    }[] = [];

    for (const cert of db.certifications) {
      if (cert.status === 'anulada') continue;
      if (cert.fee.paymentStatus !== 'pendiente' && cert.fee.paymentStatus !== 'parcial') {
        continue;
      }
      const paidUsd = cert.fee.payments.reduce((acc, p) => acc + p.amountUsd, 0);
      const remainingUsd = round2(Math.max(0, cert.fee.agreedAmountUsd - paidUsd));
      if (remainingUsd <= 0) continue;

      const referenceDate = (cert.issuanceDate || cert.createdAt).slice(0, 10);
      const refMs = parseDayMs(referenceDate);
      if (Number.isNaN(refMs)) continue;

      const daysPending = Math.floor((todayMs - refMs) / 86_400_000);
      if (daysPending > 30) {
        const client = db.clients.find((c) => c.id === cert.clientId);
        const rate = latestRate?.usdToVes || cert.appliedSummaryRate || 1;
        list.push({
          cert,
          clientName: client?.name || 'Cliente no registrado',
          referenceDate,
          daysPending,
          remainingUsd,
          remainingVes: round2(remainingUsd * rate),
        });
      }
    }

    return list.sort((a, b) => b.daysPending - a.daysPending);
  }, [db, latestRate]);

  const overdueTotalUsd = useMemo(
    () => round2(overdueAlerts.reduce((acc, item) => acc + item.remainingUsd, 0)),
    [overdueAlerts]
  );

  const filteredCerts = useMemo(() => {
    if (!db) return [];
    const q = certSearch.trim().toLowerCase();
    return db.certifications.filter((cert) => {
      if (certStatusFilter !== 'all' && cert.status !== certStatusFilter) return false;
      if (certTypeFilter !== 'all' && cert.type !== certTypeFilter) return false;
      if (!q) return true;
      const client = db.clients.find((c) => c.id === cert.clientId);
      return (
        (cert.certificateNumber || '').toLowerCase().includes(q) ||
        cert.draftCode.toLowerCase().includes(q) ||
        cert.verificationCode.toLowerCase().includes(q) ||
        cert.recipient.toLowerCase().includes(q) ||
        (client?.name || '').toLowerCase().includes(q) ||
        (client?.taxId || '').toLowerCase().includes(q)
      );
    });
  }, [db, certSearch, certStatusFilter, certTypeFilter]);

  const startNewCertification = (
    type: CertificationType = 'ingresos_personales',
    clientId?: string
  ) => {
    if (!db) return;
    const targetClient = db.clients.find((c) => c.id === clientId) || db.clients[0];
    if (!targetClient) {
      setActiveNav('clientes');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const rateObj = findRateForDate(db.rates, today);
    const tpl = db.templates.find((t) => t.type === type) || db.templates[0];
    // El consecutivo provisional se calcula sobre el máximo real: contar los
    // registros repetía códigos cuando había expedientes descartados o anulados.
    const nextDraftNumber =
      db.certifications.reduce((max, c) => {
        const match = /^BORR-(\d+)$/.exec(c.draftCode || '');
        return match ? Math.max(max, Number(match[1])) : max;
      }, 0) + 1;

    const draftStub: Certification = {
      id: `temp-${Date.now()}`,
      certificateNumber: null,
      draftCode: `BORR-${String(nextDraftNumber).padStart(4, '0')}`,
      verificationCode: `AT-${today.slice(0, 4)}-PEND`,
      clientId: targetClient.id,
      type,
      status: 'borrador',
      title: tpl
        ? tpl.headerTitle
        : `CERTIFICACIÓN DE ${CERTIFICATION_TYPE_LABELS[type].toUpperCase()}`,
      normativeRef: tpl ? tpl.normativeRef : 'NIEA 4410',
      recipient: 'A quien pueda interesar',
      city: db.settings.city,
      issuanceDate: today,
      periodStart: `${today.slice(0, 4)}-09-01`,
      periodEnd: today,
      monthsCount: 3,
      conversionRule: 'transaction_date',
      referenceRateDate: rateObj.date,
      appliedSummaryRate: rateObj.usdToVes,
      incomeItems: [],
      totalGrossUsd: 0,
      totalGrossVes: 0,
      totalDeductionsUsd: 0,
      totalDeductionsVes: 0,
      totalNetUsd: 0,
      totalNetVes: 0,
      monthlyAverageUsd: 0,
      monthlyAverageVes: 0,
      supportingDocuments: [],
      draftBodyText: '',
      closingClause: tpl ? tpl.closingClause : '',
      observations: '',
      includeSignature: true,
      includeStamp: true,
      fee: {
        agreedAmountUsd: 75,
        agreedAmountVes: round2(75 * rateObj.usdToVes),
        billingCurrency: 'USD',
        paymentStatus: 'pendiente',
        payments: [],
      },
      reprintCount: 0,
      issuedAt: null,
      createdAt: today,
      updatedAt: today,
    };

    if (tpl) {
      draftStub.draftBodyText = compileTemplateText(tpl, draftStub, targetClient, db.settings);
    }

    setEditingCert({ cert: draftStub, isNew: true });
  };

  const duplicateCertification = (source: Certification) => {
    if (!db) return;
    const today = new Date().toISOString().slice(0, 10);
    const nextDraftNumber = db.certifications.reduce((max, item) => {
      const match = /^BORR-(\\d+)$/.exec(item.draftCode || '');
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0) + 1;
    const clone: Certification = {
      ...source,
      id: `temp-${Date.now()}`,
      certificateNumber: null,
      draftCode: `BORR-${String(nextDraftNumber).padStart(4, '0')}`,
      verificationCode: `AT-${today.slice(0, 4)}-PEND`,
      status: 'borrador',
      issuanceDate: today,
      supportingDocuments: source.supportingDocuments.map(doc => ({ ...doc })),
      incomeItems: source.incomeItems.map(item => ({ ...item })),
      catalogData: source.catalogData ? structuredClone(source.catalogData) : undefined,
      fee: { ...source.fee, paymentStatus: 'pendiente', payments: [] },
      reprintCount: 0,
      issuedAt: null,
      annulledAt: null,
      annulledReason: undefined,
      createdAt: today,
      updatedAt: today,
    };
    setEditingCert({ cert: clone, isNew: true });
  };

  const handleSaveCert = async (cert: Certification, isNew: boolean): Promise<Certification> => {
    const url = isNew ? '/api/certifications' : `/api/certifications/${cert.id}`;
    const method = isNew ? 'POST' : 'PUT';
    const resp = await authFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cert),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Error guardando certificación.');
    const saved: Certification = data.certification;
    setDb((prev) => {
      if (!prev) return prev;
      const nextList = isNew
        ? [saved, ...prev.certifications]
        : prev.certifications.map((c) => (c.id === saved.id ? saved : c));
      return {
        ...prev,
        certifications: nextList,
        auditLogs: data.auditLogs || prev.auditLogs,
      };
    });
    return saved;
  };

  const handleIssueCert = async (cert: Certification, isNew: boolean): Promise<Certification> => {
    const targetCert = await handleSaveCert(cert, isNew);
    const resp = await authFetch(`/api/certifications/${targetCert.id}/issue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(targetCert),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Error emitiendo certificación.');
    const issued: Certification = data.certification;
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        certifications: prev.certifications.map((c) => (c.id === issued.id ? issued : c)),
        settings: data.settings || prev.settings,
        auditLogs: data.auditLogs || prev.auditLogs,
      };
    });
    return issued;
  };

  const handleAnnulCert = async (certId: string, reason: string): Promise<Certification> => {
    const resp = await authFetch(`/api/certifications/${certId}/annul`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Error anulando folio.');
    const updated: Certification = data.certification;
    setDb((prev) =>
      prev
        ? {
            ...prev,
            certifications: prev.certifications.map((c) => (c.id === updated.id ? updated : c)),
            auditLogs: data.auditLogs || prev.auditLogs,
          }
        : prev
    );
    return updated;
  };

  const handleDiscardCert = async (certId: string) => {
    const resp = await authFetch(`/api/certifications/${certId}`, { method: 'DELETE' });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'No se pudo descartar el borrador.');
    setDb((prev) =>
      prev
        ? {
            ...prev,
            certifications: prev.certifications.filter((c) => c.id !== certId),
            auditLogs: data.auditLogs || prev.auditLogs,
          }
        : prev
    );
  };

  const handleLogReprint = async (certId: string) => {
    const resp = await authFetch(`/api/certifications/${certId}/reprint`, { method: 'POST' });
    if (!resp.ok) return;
    const data = await resp.json();
    const updated: Certification = data.certification;
    setDb((prev) =>
      prev
        ? {
            ...prev,
            certifications: prev.certifications.map((c) => (c.id === updated.id ? updated : c)),
            auditLogs: data.auditLogs || prev.auditLogs,
          }
        : prev
    );
  };

  const handleAddPayment = async (
    certId: string,
    payment: Partial<FeePayment> & { markExempt?: boolean }
  ): Promise<Certification> => {
    const resp = await authFetch(`/api/certifications/${certId}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payment),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Error registrando pago.');
    const updated: Certification = data.certification;
    setDb((prev) =>
      prev
        ? {
            ...prev,
            certifications: prev.certifications.map((c) => (c.id === updated.id ? updated : c)),
            auditLogs: data.auditLogs || prev.auditLogs,
          }
        : prev
    );
    return updated;
  };

  const handleSaveClient = async (client: Partial<Client>, existingId?: string) => {
    const url = existingId ? `/api/clients/${existingId}` : '/api/clients';
    const method = existingId ? 'PUT' : 'POST';
    const resp = await authFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(client),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Error guardando cliente.');
    const saved: Client = data.client;
    setDb((prev) => {
      if (!prev) return prev;
      const list = existingId
        ? prev.clients.map((c) => (c.id === saved.id ? saved : c))
        : [saved, ...prev.clients];
      return { ...prev, clients: list, auditLogs: data.auditLogs || prev.auditLogs };
    });
  };

  const handleSaveRate = async (rate: Partial<ExchangeRate>) => {
    const resp = await authFetch('/api/rates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rate),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Error guardando tasa.');
    setDb((prev) =>
      prev ? { ...prev, rates: data.rates, auditLogs: data.auditLogs || prev.auditLogs } : prev
    );
  };

  const handleDeleteRate = async (id: string) => {
    const resp = await authFetch(`/api/rates/${id}`, { method: 'DELETE' });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'No se pudo eliminar la tasa.');
    setDb((prev) =>
      prev ? { ...prev, rates: data.rates, auditLogs: data.auditLogs || prev.auditLogs } : prev
    );
  };

  const handleSaveTemplate = async (tpl: CertificationTemplate) => {
    const resp = await authFetch(`/api/templates/${tpl.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tpl),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Error guardando plantilla.');
    const saved: CertificationTemplate = data.template;
    setDb((prev) =>
      prev
        ? {
            ...prev,
            templates: prev.templates.map((t) => (t.id === saved.id ? saved : t)),
            auditLogs: data.auditLogs || prev.auditLogs,
          }
        : prev
    );
  };

  const handleCreateTemplate = async (tpl: Partial<CertificationTemplate>) => {
    const resp = await authFetch('/api/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tpl),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Error creando plantilla.');
    setDb((prev) =>
      prev
        ? {
            ...prev,
            templates: [...prev.templates, data.template],
            auditLogs: data.auditLogs || prev.auditLogs,
          }
        : prev
    );
  };

  const handleSaveSettings = async (nextSettings: FirmSettings) => {
    const resp = await authFetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextSettings),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Error guardando configuración.');
    setDb((prev) =>
      prev
        ? { ...prev, settings: data.settings, auditLogs: data.auditLogs || prev.auditLogs }
        : prev
    );
  };


  const createBackupDownload = async () => {
    if (!authToken) throw new Error('La sesión no está disponible. Inicie sesión nuevamente.');
    const response = await fetch('/api/database/backup', { headers: { Authorization: `Bearer ${authToken}` } });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'No se pudo crear el respaldo SQLite.');
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `CertificacionesVE-respaldo-${new Date().toISOString().slice(0, 10)}.sqlite3`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleBackupDatabase = async () => {
    setBackupBusy(true);
    setBackupNotice(null);
    try {
      await createBackupDownload();
      setBackupNotice('Respaldo SQLite descargado. Guárdelo en un lugar seguro fuera del equipo.');
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : 'Error al generar el respaldo local.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreDatabase = async (file: File) => {
    if (!authToken) throw new Error('La sesión no está disponible. Inicie sesión nuevamente.');
    const response = await fetch('/api/database/restore', {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/octet-stream' },
      body: file,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'No se pudo restaurar el respaldo.');
    await fetchBootstrap(authToken);
  };

  const handleFactoryReset = async () => {
    if (!authToken) throw new Error('La sesión no está disponible. Inicie sesión nuevamente.');
    const response = await fetch('/api/database/reset', {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmation: 'RESTABLECER' }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'No se pudo ejecutar el reset de fábrica.');
    window.location.reload();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md flex flex-col items-center space-y-4">
          <img
            src="/brand/android-chrome-512.png"
            alt="Certificaciones VE"
            className="w-12 h-12 rounded-xl shadow-sm object-contain"
          />
          <div className="w-full space-y-3">
            <div className="h-5 w-40 mx-auto bg-slate-200 rounded animate-pulse" />
            <div className="h-24 ui-card animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (publicVerifyMode && !authToken) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
        <header className="relative bg-white px-6 py-3 flex items-center justify-between gap-4 border-b border-slate-200">
          <img
            src="/brand/logo-horizontal.png"
            alt="CERTIFICACIONES VE — Software para Contadores Públicos"
            className="h-10 sm:h-11 w-auto object-contain"
          />
          <button
            type="button"
            onClick={() => setPublicVerifyMode(false)}
            className="px-3.5 py-2 text-xs font-semibold bg-[#6b1028] text-white rounded-md hover:bg-[#851b38] transition-colors cursor-pointer whitespace-nowrap"
          >
            Iniciar Sesión
          </button>
          <span className="brand-tricolor absolute inset-x-0 bottom-0 h-[2px]" aria-hidden="true" />
        </header>
        <main className="flex-1 p-6 md:p-10 max-w-4xl w-full mx-auto">
          <VerifyView initialQuery={verifyParam} />
        </main>
        <footer className="bg-white border-t border-slate-200 px-6 py-4 flex flex-wrap items-center justify-center gap-3 text-xs font-semibold text-slate-600">
          <span>Software desarrollado por</span>
          <img
            src="/brand/desarrollador-efas.jpg"
            alt="EFAS Freelancer Soluciones Digitales"
            className="h-10 w-auto object-contain"
          />
        </footer>
      </div>
    );
  }

  if (!licenseStatus?.allowed) {
    return (
      <LicenseGate
        status={licenseStatus}
        onAuthorized={async () => {
          const [licenseResponse, authResponse] = await Promise.all([
            fetch('/api/license/status', { cache: 'no-store' }),
            fetch('/api/auth/status', { cache: 'no-store' }),
          ]);
          if (!licenseResponse.ok) throw new Error('No se pudo actualizar el estado de la licencia.');
          if (!authResponse.ok) throw new Error('No se pudo consultar el acceso del contador.');
          setLicenseStatus(await licenseResponse.json());
          setAuthStatus(await authResponse.json());
        }}
      />
    );
  }

  if (!authToken) {
    return (
      <>
        {licenseStatus?.mode === 'trial' && licenseStatus.expiresAt && (
          <TrialBanner expiresAt={licenseStatus.expiresAt} />
        )}
        <LoginView
          authStatus={
            authStatus || {
              configured: false,
              envManaged: false,
              authenticated: false,
              user: null,
            }
          }
          onAuthenticated={handleAuthenticated}
          onOpenPublicVerify={() => setPublicVerifyMode(true)}
        />
      </>
    );
  }

  if (error || !db) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="ui-card p-6 max-w-md text-center space-y-3">
          <img
            src="/brand/logo-horizontal.png"
            alt="CERTIFICACIONES VE"
            className="h-9 w-auto mx-auto object-contain"
          />
          <p className="text-sm font-semibold text-red-700">
            Error al inicializar CERTIFICACIONES VE
          </p>
          <p className="text-xs text-slate-600">{error}</p>
        </div>
      </div>
    );
  }

  if (editingCert) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col relative">
        <ModuleHelp moduleId="cert-editor" floating />
        <CertificationWorkbench
          initialCertification={editingCert.cert}
          isNew={editingCert.isNew}
          clients={db.clients}
          rates={db.rates}
          templates={db.templates}
          settings={db.settings}
          onSave={handleSaveCert}
          onIssue={handleIssueCert}
          onAnnul={handleAnnulCert}
          onDiscard={handleDiscardCert}
          onLogReprint={handleLogReprint}
          onAddPayment={handleAddPayment}
          onClose={() => setEditingCert(null)}
        />
      </div>
    );
  }

  const activeNavObj = NAV_ITEMS.find((n) => n.id === activeNav);

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--text-main)] flex relative">
      {licenseStatus?.mode === 'trial' && licenseStatus.expiresAt && (
        <TrialBanner expiresAt={licenseStatus.expiresAt} />
      )}
      {/* Fondo de agua institucional: Bandera de Venezuela (8 estrellas) + Escudo Oficial FCCPV */}
      <div
        aria-hidden="true"
        className="no-print pointer-events-none select-none fixed inset-0 z-0 overflow-hidden"
      >
        <div
          className="absolute inset-0 opacity-[0.085] [&>svg]:w-full [&>svg]:h-full"
          dangerouslySetInnerHTML={{ __html: venezuelaFlagSvg }}
        />
        <div className="absolute inset-0 bg-gradient-to-br from-white/55 via-transparent to-white/60" />
        <div
          className="absolute right-10 bottom-8 w-[340px] h-[390px] opacity-[0.075] overflow-hidden [&>svg]:w-full [&>svg]:h-full"
          dangerouslySetInnerHTML={{ __html: fccpvEmblemSvg }}
        />
      </div>

      {/* Sidebar Desktop */}
      <aside className="no-print relative z-10 hidden lg:flex lg:w-64 lg:flex-col bg-[var(--surface-sidebar)] backdrop-blur-sm border-r border-[var(--sidebar-border)] shrink-0">
        <div className="shrink-0 bg-white border-b border-slate-200">
          <div className="py-3 px-4 flex items-center">
            <img
              src="/brand/logo-horizontal.png"
              alt="CERTIFICACIONES VE — Software para Contadores Públicos"
              className="w-full max-w-[216px] h-auto object-contain"
            />
          </div>
          <div className="brand-tricolor h-[3px]" />
        </div>

        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = activeNav === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveNav(id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'ui-nav-active'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Perfil del Contador y Cierre de Sesión */}
        <div className="p-4 border-t border-[var(--sidebar-border)] space-y-3">
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="w-9 h-9 rounded-full bg-[#6b1028] text-[#F1E3C2] flex items-center justify-center text-[11px] font-semibold border border-[#C9A34A]/55 shrink-0"
            >
              {initialsAvatar(authUser?.displayName || db.settings.accountantName)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {authUser?.displayName || db.settings.accountantName}
              </p>
              <p className="font-mono-num text-[11px] text-slate-500 truncate">
                {db.settings.cpcNumber}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

          <div className="pt-2.5 flex flex-col items-center justify-center gap-1">
            <span className="ui-eyebrow text-[9px] text-slate-500">
              Software desarrollado por
            </span>
            <img
              src="/brand/desarrollador-efas.jpg"
              alt="EFAS Freelancer Soluciones Digitales"
              className="h-9 w-auto object-contain"
            />
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="relative pl-4 pr-3 py-3 bg-white flex items-center justify-between border-b border-slate-200">
              <img
                src="/brand/logo-horizontal.png"
                alt="CERTIFICACIONES VE — Software para Contadores Públicos"
                className="h-10 w-auto object-contain max-w-[195px]"
              />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
              <span className="brand-tricolor absolute inset-x-0 bottom-0 h-[2px]" aria-hidden="true" />
            </div>
            <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
              {NAV_ITEMS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveNav(id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                    activeNav === id ? 'ui-nav-active' : 'text-slate-600'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 rounded-md"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Cerrar Sesión</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Top Bar Contract */}
        <header className="no-print relative h-14 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-6 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900"
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="font-medium text-slate-900 whitespace-nowrap">
                {db.settings.firmName || 'CERTIFICACIONES VE'}
              </span>
              <span aria-hidden="true">/</span>
              <span className="whitespace-nowrap">{activeNavObj?.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <ModuleHelp moduleId={activeNav} />
            <button
              type="button"
              onClick={() => startNewCertification('ingresos_personales')}
              className="ui-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Nueva Certificación</span>
            </button>
          </div>
          <span className="brand-tricolor absolute inset-x-0 bottom-0 h-[2px] opacity-80" aria-hidden="true" />
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-6 md:p-8 max-w-[1400px] w-full mx-auto">
          {/* RESUMEN */}
          {activeNav === 'resumen' && (
            <div className="space-y-8">
              <section className="ui-hero px-6 py-6 md:px-8 md:py-7">
                <div className="ui-hero-glow -right-16 -top-24 h-64 w-64" aria-hidden="true" />
                <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                  <div className="min-w-0">
                    <p className="ui-eyebrow text-[#E3C583]/85">Panel de control contable</p>
                    <h1 className="ui-title mt-1.5 text-2xl font-semibold !text-white md:text-[27px]">
                      {db.settings.firmName || 'CERTIFICACIONES VE'}
                    </h1>
                    <p className="mt-2 max-w-2xl text-xs leading-relaxed text-[#D8E4F0]/80">
                      Certificaciones de ingresos con folio verificable, cálculo multimoneda a tasa BCV
                      y expedientes custodiados en su base SQLite local.
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-[#D8E4F0]/75">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#C9A34A]" />
                        {db.settings.accountantName || 'Contador responsable'}
                        {db.settings.cpcNumber ? ` · ${db.settings.cpcNumber}` : ''}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <RefreshCw className="h-3.5 w-3.5 text-[#C9A34A]" />
                        {latestRate
                          ? `BCV Bs. ${formatRate(latestRate.usdToVes)} · ${latestRate.date}`
                          : 'Tasa BCV pendiente de registrar'}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 text-[#C9A34A]" />
                        {db.clients.length} {db.clients.length === 1 ? 'expediente' : 'expedientes'}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => startNewCertification('ingresos_personales')}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#C9A34A] px-4 py-2 text-xs font-semibold text-[#2B0713] hover:bg-[#DDB865] transition-colors cursor-pointer"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" /> Nueva certificación
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBackupDatabase()}
                      disabled={backupBusy}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/25 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-50 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" /> {backupBusy ? 'Respaldando…' : 'Respaldo SQLite'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveNav('configuracion')}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/25 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <Settings className="h-3.5 w-3.5" /> Identidad de la firma
                    </button>
                  </div>
                </div>
              </section>

              {backupNotice && (
                <p role="status" className="text-[11px] text-[var(--text-muted)] border-l-2 border-[var(--brand-gold)] pl-2">
                  {backupNotice}
                </p>
              )}

              {/* 4 KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="ui-card border-t-2 border-t-[var(--brand-gold)] p-5">
                  <p className="ui-eyebrow">Certificaciones Emitidas</p>
                  <p className="ui-title font-mono-num text-2xl font-semibold mt-1.5">
                    {kpis.issuedCount}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono-num">
                    Volumen: USD {formatUSD(kpis.totalCertifiedUsd)}
                  </p>
                </div>

                <div className="ui-card p-5">
                  <p className="ui-eyebrow">En Borrador / Revisión</p>
                  <p className="font-mono-num text-2xl font-semibold text-amber-700 mt-1.5">
                    {kpis.pendingCount}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Expedientes pendientes por emitir
                  </p>
                </div>

                <div className="ui-card p-5">
                  <p className="ui-eyebrow">Honorarios por Cobrar</p>
                  <p className="ui-title font-mono-num text-2xl font-semibold mt-1.5">
                    USD {formatUSD(kpis.receivableUsd)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Saldo pendiente de liquidación
                  </p>
                </div>

                <div className="ui-card p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="ui-eyebrow">Tasa BCV Vigente</p>

                  </div>
                  <p className="ui-title font-mono-num text-2xl font-semibold mt-1.5">
                    Bs. {latestRate ? formatRate(latestRate.usdToVes) : '—'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono-num">
                    Fecha: {latestRate?.date || 'sin registrar'}
                  </p>
                </div>
              </div>

              {/* Accesos Rápidos por Modalidad */}
              <div className="ui-card p-5 space-y-3">
                <h2 className="ui-title text-sm font-semibold">
                  Elaborar Nueva Certificación por Modalidad
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {(Object.entries(CERTIFICATION_TYPE_LABELS) as [CertificationType, string][]).map(
                    ([typeKey, label]) => (
                      <button
                        key={typeKey}
                        type="button"
                        onClick={() => startNewCertification(typeKey)}
                        className="text-left p-3.5 border border-slate-200 bg-white/80 rounded-md hover:border-[#6b1028] hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-[#6b1028]">{label}</p>
                        <p className="text-[11px] text-slate-500 mt-1">Iniciar expediente →</p>
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Alertas de Vencimiento (>30 días pendientes de cobro) */}
              <section className="ui-card overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 ${
                        overdueAlerts.length > 0 ? 'text-[var(--status-err)]' : 'text-slate-400'
                      }`}
                    />
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        Alertas de Vencimiento
                      </h2>
                      <p className="text-[11px] text-slate-500">
                        Certificaciones pendientes de cobro con más de 30 días de antigüedad.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-5">
                    {overdueAlerts.length > 0 && (
                      <div className="text-right">
                        <span className="text-xs font-semibold text-[var(--status-err)] font-mono-num">
                          {overdueAlerts.length}{' '}
                          {overdueAlerts.length === 1 ? 'alerta' : 'alertas'} · USD{' '}
                          {formatUSD(overdueTotalUsd)}
                        </span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveNav('honorarios')}
                      className="text-xs font-medium text-[#6b1028] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Ir a Honorarios
                    </button>
                  </div>
                </div>

                {overdueAlerts.length === 0 ? (
                  <div className="px-5 py-4 flex items-center gap-2.5 text-xs text-slate-600">
                    <CheckCircle2 className="w-4 h-4 text-[var(--status-ok)] shrink-0" />
                    <span>
                      Al día: no hay certificaciones pendientes de cobro con más de 30 días de antigüedad.
                    </span>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-500">
                          <th className="py-2.5 px-4 font-medium">Folio / Borrador</th>
                          <th className="py-2.5 px-4 font-medium">Cliente</th>
                          <th className="py-2.5 px-4 font-medium">Fecha Ref.</th>
                          <th className="py-2.5 px-4 font-medium">Antigüedad</th>
                          <th className="py-2.5 px-4 font-medium">Estado Cobro</th>
                          <th className="py-2.5 px-4 font-medium text-right">Saldo Pendiente</th>
                          <th className="py-2.5 px-4 text-right font-medium">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {overdueAlerts.map(
                          ({
                            cert,
                            clientName,
                            referenceDate,
                            daysPending,
                            remainingUsd,
                            remainingVes,
                          }) => (
                            <tr key={cert.id} className="hover:bg-slate-50/80">
                              <td className="py-2.5 px-4 font-mono-num font-semibold text-[#6b1028] whitespace-nowrap">
                                {cert.certificateNumber || cert.draftCode}
                              </td>
                              <td className="py-2.5 px-4 text-slate-800 max-w-[220px] truncate">
                                {clientName}
                              </td>
                              <td className="py-2.5 px-4 font-mono-num text-slate-600 whitespace-nowrap">
                                {referenceDate}
                              </td>
                              <td className="py-2.5 px-4 whitespace-nowrap">
                                <span
                                  style={{
                                    color:
                                      daysPending >= 60
                                        ? 'var(--status-err)'
                                        : 'var(--status-warn)',
                                  }}
                                  className="inline-flex items-center gap-1.5 font-mono-num font-semibold"
                                >
                                  <Clock className="w-3.5 h-3.5 shrink-0" />
                                  <span>{daysPending} días</span>
                                </span>
                              </td>
                              <td className="py-2.5 px-4">
                                <FeeStatusText status={cert.fee.paymentStatus} />
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                <p className="font-mono-num font-semibold text-slate-900">
                                  USD {formatUSD(remainingUsd)}
                                </p>
                                <p className="font-mono-num text-[11px] text-slate-500">
                                  Bs. {formatVES(remainingVes)}
                                </p>
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-3">
                                <button
                                  type="button"
                                  onClick={() => setActiveNav('honorarios')}
                                  className="text-xs font-medium text-[#6b1028] hover:underline cursor-pointer"
                                >
                                  Gestionar cobro
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingCert({ cert, isNew: false })}
                                  className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                                >
                                  Abrir
                                </button>
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Últimas Certificaciones + Actividad */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 ui-card overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Certificaciones Recientes
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveNav('certificaciones')}
                      className="text-xs font-medium text-[#6b1028] hover:underline cursor-pointer"
                    >
                      Ver todas
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-500">
                          <th className="py-2.5 px-4 font-medium">Folio</th>
                          <th className="py-2.5 px-4 font-medium">Cliente</th>
                          <th className="py-2.5 px-4 font-medium">Modalidad</th>
                          <th className="py-2.5 px-4 font-medium text-right">Neto USD</th>
                          <th className="py-2.5 px-4 font-medium">Estado</th>
                          <th className="py-2.5 px-4 text-right font-medium">Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {db.certifications.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                              Aún no hay certificaciones registradas. Cuando guardes o emitas la primera,
                              aparecerá aquí.
                            </td>
                          </tr>
                        ) : (
                          db.certifications.slice(0, 6).map((cert) => {
                            const client = db.clients.find((c) => c.id === cert.clientId);
                            return (
                              <tr key={cert.id} className="hover:bg-slate-50/80">
                                <td className="py-2.5 px-4 font-mono-num font-semibold text-[#6b1028] whitespace-nowrap">
                                  {cert.certificateNumber || cert.draftCode}
                                </td>
                                <td className="py-2.5 px-4 text-slate-800 max-w-[180px] truncate">
                                  {client?.name || '—'}
                                </td>
                                <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                                  {CERTIFICATION_TYPE_LABELS[cert.type]}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono-num font-medium text-slate-900 whitespace-nowrap">
                                  USD {formatUSD(cert.totalNetUsd)}
                                </td>
                                <td className="py-2.5 px-4">
                                  <CertStatusText status={cert.status} />
                                </td>
                                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => setEditingCert({ cert, isNew: false })}
                                    className="text-xs font-medium text-[#6b1028] hover:underline cursor-pointer"
                                  >
                                    Abrir
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="lg:col-span-4 ui-card overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">Auditoría Reciente</h2>
                    <button
                      type="button"
                      onClick={() => setActiveNav('auditoria')}
                      className="text-xs font-medium text-[#6b1028] hover:underline cursor-pointer"
                    >
                      Bitácora
                    </button>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {db.auditLogs.slice(0, 5).map((log) => (
                      <div key={log.id} className="p-4 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900">{log.action}</span>
                          <span className="font-mono-num text-[11px] text-slate-400">
                            {log.timestamp.slice(0, 10)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">{log.details}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* CERTIFICACIONES */}
          {activeNav === 'certificaciones' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Archivo de Certificaciones de Ingresos
                  </h2>
                  <p className="text-xs text-slate-600">
                    Listado completo de borradores, expedientes en revisión, folios emitidos y anulaciones.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => startNewCertification('ingresos_personales')}
                  className="ui-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>Nueva Certificación</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[240px] max-w-md">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={certSearch}
                    onChange={(e) => setCertSearch(e.target.value)}
                    placeholder="Buscar por folio, cliente, RIF, código o destinatario..."
                    className="ui-input w-full pl-9 pr-3 py-2 text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={certTypeFilter}
                    onChange={(e) =>
                      setCertTypeFilter(e.target.value as 'all' | CertificationType)
                    }
                    className="ui-input px-3 py-2 text-xs"
                  >
                    <option value="all">Todas las modalidades</option>
                    {Object.entries(CERTIFICATION_TYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1 p-1 bg-slate-100/90 border border-slate-200 rounded-lg">
                    {(
                      [
                        ['all', 'Todos'],
                        ['borrador', 'Borrador'],
                        ['en_revision', 'Revisión'],
                        ['emitida', 'Emitidas'],
                        ['anulada', 'Anuladas'],
                      ] as ['all' | CertificationStatus, string][]
                    ).map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setCertStatusFilter(k)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          certStatusFilter === k
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="ui-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-500">
                        <th className="py-2.5 px-4 font-medium">Folio / Borrador</th>
                        <th className="py-2.5 px-4 font-medium">Cliente</th>
                        <th className="py-2.5 px-4 font-medium">Tipo</th>
                        <th className="py-2.5 px-4 font-medium">Emisión</th>
                        <th className="py-2.5 px-4 font-medium text-right">Neto USD</th>
                        <th className="py-2.5 px-4 font-medium text-right">Equivalente Bs.</th>
                        <th className="py-2.5 px-4 font-medium">Estado</th>
                        <th className="py-2.5 px-4 font-medium">Honorario</th>
                        <th className="py-2.5 px-4 text-right font-medium">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredCerts.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-slate-500">
                            No hay certificaciones que coincidan con el filtro aplicado.
                          </td>
                        </tr>
                      ) : (
                        filteredCerts.map((cert) => {
                          const client = db.clients.find((c) => c.id === cert.clientId);
                          return (
                            <tr key={cert.id} className="hover:bg-slate-50/80">
                              <td className="py-2.5 px-4 font-mono-num font-semibold text-[#6b1028] whitespace-nowrap">
                                {cert.certificateNumber || cert.draftCode}
                              </td>
                              <td className="py-2.5 px-4">
                                <p className="font-medium text-slate-900">{client?.name || '—'}</p>
                                <p className="font-mono-num text-[11px] text-slate-500">
                                  {client?.taxId}
                                </p>
                              </td>
                              <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                                {CERTIFICATION_TYPE_LABELS[cert.type]}
                              </td>
                              <td className="py-2.5 px-4 font-mono-num text-slate-600 whitespace-nowrap">
                                {cert.issuanceDate}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono-num font-medium text-slate-900 whitespace-nowrap">
                                {formatUSD(cert.totalNetUsd)}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono-num text-slate-700 whitespace-nowrap">
                                {formatVES(cert.totalNetVes)}
                              </td>
                              <td className="py-2.5 px-4">
                                <CertStatusText status={cert.status} />
                              </td>
                              <td className="py-2.5 px-4">
                                <FeeStatusText status={cert.fee.paymentStatus} />
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-3">
                                <button
                                  type="button"
                                  onClick={() => setEditingCert({ cert, isNew: false })}
                                  className="text-xs font-medium text-[#6b1028] hover:underline cursor-pointer"
                                >
                                  Abrir
                                </button>
                                <button
                                  type="button"
                                  onClick={() => duplicateCertification(cert)}
                                  className="text-xs font-medium text-slate-600 hover:underline cursor-pointer"
                                  title="Crear un nuevo borrador con los datos de esta certificación"
                                >
                                  Duplicar
                                </button>
                                {client && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await generateCertificationPdf(cert, client, db.settings);
                                      if (cert.status === 'emitida') {
                                        await handleLogReprint(cert.id);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                                    title="Descargar PDF"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>PDF</span>
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* CLIENTES Y EXPEDIENTES */}
          {activeNav === 'clientes' && (
            <ClientsView
              clients={db.clients}
              certifications={db.certifications}
              onSaveClient={handleSaveClient}
              onOpenCertification={(cert) => setEditingCert({ cert, isNew: false })}
              onNewCertificationForClient={(clientId) =>
                startNewCertification('ingresos_personales', clientId)
              }
            />
          )}

          {/* TASAS BCV */}
          {activeNav === 'tasas' && (
            <RatesView
              rates={db.rates}
              onSaveRate={handleSaveRate}
              onDeleteRate={handleDeleteRate}
            />
          )}

          {/* HONORARIOS */}
          {activeNav === 'honorarios' && (
            <FeesView
              certifications={db.certifications}
              clients={db.clients}
              rates={db.rates}
              onAddPayment={handleAddPayment}
              onOpenCertification={(cert) => setEditingCert({ cert, isNew: false })}
            />
          )}

          {/* PLANTILLAS */}
          {activeNav === 'plantillas' && (
            <TemplatesView
              templates={db.templates}
              onSaveTemplate={handleSaveTemplate}
              onCreateTemplate={handleCreateTemplate}
            />
          )}

          {/* VERIFICAR FOLIO */}
          {activeNav === 'verificar' && (
            <VerifyView
              certifications={db.certifications}
              clients={db.clients}
              settings={db.settings}
              initialQuery={verifyParam}
              onLogReprint={handleLogReprint}
              onOpenCertification={(cert) => setEditingCert({ cert, isNew: false })}
            />
          )}

          {/* AUDITORÍA */}
          {activeNav === 'auditoria' && <AuditLogView logs={db.auditLogs} />}

          {/* CATÁLOGO DE SERVICIOS PROFESIONALES */}
          {activeNav === 'servicios' && <ProfessionalServicesView />}

          {/* CONFIGURACIÓN */}
          {activeNav === 'configuracion' && (
            <div className="space-y-6">
              <FirmSettingsView settings={db.settings} onSaveSettings={handleSaveSettings} />
              <DatabaseMaintenance
                onCreateBackup={createBackupDownload}
                onRestoreBackup={handleRestoreDatabase}
                onFactoryReset={handleFactoryReset}
              />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
