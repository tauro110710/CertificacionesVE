import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock3, KeyRound, ShieldCheck } from 'lucide-react';

type LicenseStatus = {
  allowed: boolean;
  mode: 'licensed' | 'trial' | 'expired' | 'none';
  expiresAt: string | null;
};

type Props = {
  status: LicenseStatus | null;
  onAuthorized: () => Promise<void>;
};

export const LicenseGate: React.FC<Props> = ({ status, onAuthorized }) => {
  const [licenseKey, setLicenseKey] = useState('');
  const [busy, setBusy] = useState<'trial' | 'activate' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState('');

  useEffect(() => {
    if (!status?.expiresAt) {
      setRemaining('');
      return;
    }
    const update = () => {
      const ms = Math.max(0, Date.parse(status.expiresAt!) - Date.now());
      const hours = Math.floor(ms / 3600000);
      const minutes = Math.floor((ms % 3600000) / 60000);
      const seconds = Math.floor((ms % 60000) / 1000);
      setRemaining(`${hours} h ${minutes} min ${seconds} s`);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [status?.expiresAt]);

  const startTrial = async () => {
    setBusy('trial');
    setError(null);
    try {
      const response = await fetch('/api/license/trial', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo iniciar la prueba.');
      await onAuthorized();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al iniciar la prueba.');
    } finally {
      setBusy(null);
    }
  };

  const refreshTrial = async () => {
    setBusy('trial');
    setError(null);
    try {
      const response = await fetch('/api/license/trial-refresh', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se encontró una extensión vigente en CRM-SICOVEN.');
      await onAuthorized();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al consultar la extensión.');
    } finally {
      setBusy(null);
    }
  };

  const activate = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy('activate');
    setError(null);
    try {
      const response = await fetch('/api/license/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudo activar la licencia.');
      await onAuthorized();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al activar la licencia.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center px-5 py-10 bg-[#f3f5f8]">
      <section className="w-full max-w-xl rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden">
        <header className="bg-[#6B1028] px-7 py-7 text-white">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-xl bg-white/10 flex items-center justify-center">
              <ShieldCheck className="h-7 w-7 text-[#E8C46B]" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-[.2em] text-[#E8C46B]">Certificaciones VE</p>
              <h1 className="text-2xl font-semibold">Licencia del producto</h1>
            </div>
          </div>
        </header>
        <div className="p-7 sm:p-9 space-y-6">
          {status?.mode === 'licensed' ? (
            <div className="flex gap-3 rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-emerald-800">
              <CheckCircle2 className="h-6 w-6 shrink-0" />
              <div><p className="font-semibold">Licencia vitalicia activa</p><p className="text-sm">Este equipo está autorizado permanentemente, incluso sin conexión a Internet.</p></div>
            </div>
          ) : status?.mode === 'trial' ? (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-5">
              <div className="flex items-center gap-2 text-amber-900 font-semibold"><Clock3 className="h-5 w-5" /> Prueba gratuita activa</div>
              <p className="mt-2 text-sm text-amber-900">Tiempo restante: <strong>{remaining || 'calculando…'}</strong></p>
              <p className="mt-1 text-xs text-amber-800">La prueba dura 48 horas desde su inicio y no genera cobros automáticos.</p>
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-5">
              <h2 className="font-semibold text-slate-900">{status?.mode === 'expired' ? 'La prueba gratuita ha finalizado' : 'Activa Certificaciones VE'}</h2>
              <p className="mt-2 text-sm text-slate-600">Puedes iniciar una única prueba gratuita de 48 horas en este equipo o activar la licencia vitalicia.</p>
            </div>
          )}

          {error && <div role="alert" className="flex gap-2 rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-800"><AlertCircle className="h-5 w-5 shrink-0" />{error}</div>}

          {(status?.mode === 'none' || status?.mode === 'expired') && (
            <button type="button" onClick={status?.mode === 'expired' ? refreshTrial : startTrial} disabled={busy !== null} className="w-full rounded-xl bg-[#0F6B4F] hover:bg-[#0b5941] disabled:opacity-60 text-white font-semibold py-3.5 transition">
              {busy === 'trial' ? 'Consultando CRM-SICOVEN…' : status?.mode === 'expired' ? 'Consultar extensión de prueba CRM-SICOVEN' : 'Iniciar prueba gratuita · 48 horas'}
            </button>
          )}

          {false && status?.mode === 'none' && (
            <button type="button" onClick={startTrial} disabled={busy !== null} className="w-full rounded-xl bg-[#0F6B4F] hover:bg-[#0b5941] disabled:opacity-60 text-white font-semibold py-3.5 transition">
              {busy === 'trial' ? 'Iniciando prueba…' : 'Iniciar prueba gratuita · 48 horas'}
            </button>
          )}

          {status?.mode !== 'licensed' && (
            <form onSubmit={activate} className="space-y-3">
              <label htmlFor="license-key" className="block text-sm font-semibold text-slate-700">Clave de licencia</label>
              <div className="relative">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input id="license-key" value={licenseKey} onChange={e => setLicenseKey(e.target.value)} required maxLength={120} placeholder="Introduce tu clave de activación" className="w-full rounded-lg border border-slate-300 py-3 pl-10 pr-3 text-sm outline-none focus:border-[#6B1028] focus:ring-2 focus:ring-[#6B1028]/10" />
              </div>
              <button type="submit" disabled={busy !== null || !licenseKey.trim()} className="w-full rounded-xl bg-[#6B1028] hover:bg-[#173d5f] disabled:opacity-60 text-white font-semibold py-3.5 transition">
                {busy === 'activate' ? 'Validando licencia…' : 'Activar licencia vitalicia · US$50'}
              </button>
            </form>
          )}

          <a href="https://efasfreelancer.vercel.app/" target="_blank" rel="noopener noreferrer" className="block text-center text-sm font-semibold text-[#6B1028] underline underline-offset-4">Consultar y comprar la licencia en CRM-SICOVEN</a>
          <p className="text-xs leading-relaxed text-slate-500 text-center">La activación inicial requiere Internet. Después, la licencia vitalicia funciona sin conexión. La prueba no se reinicia al reinstalar y nunca genera cargos automáticos.</p>
        </div>
      </section>
    </main>
  );
};
