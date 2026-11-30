import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  User,
} from 'lucide-react';
import { AuthStatus, AuthUser } from '../types';
import {
  buildFccpvEmblemSvg,
  buildVenezuelanFlagWatermarkSvg,
} from '../utils/fccpvEmblem';

interface LoginViewProps {
  authStatus: AuthStatus;
  onAuthenticated: (token: string, user: AuthUser) => void;
  onOpenPublicVerify?: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  authStatus,
  onAuthenticated,
  onOpenPublicVerify,
}) => {
  const isFirstRunSetup = !authStatus.configured;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fccpvEmblemSvg = useMemo(() => buildFccpvEmblemSvg(), []);
  const venezuelaFlagSvg = useMemo(() => buildVenezuelanFlagWatermarkSvg(), []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setErrorMsg('Debe ingresar su usuario y contraseña.');
      return;
    }

    if (isFirstRunSetup) {
      if (cleanUser.length < 3) {
        setErrorMsg('El usuario debe tener al menos 3 caracteres.');
        return;
      }
      if (password.length < 6) {
        setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Las contraseñas no coinciden.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = isFirstRunSetup ? '/api/auth/setup' : '/api/auth/login';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'No se pudo autenticar el acceso.');
      }
      onAuthenticated(data.token, data.user);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Error de autenticación.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--text-main)] relative flex flex-col justify-between overflow-hidden">
      {/* Fondo de agua institucional: Bandera de Venezuela + Escudo FCCPV */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden"
      >
        <div
          className="absolute inset-0 opacity-[0.075] [&>svg]:w-full [&>svg]:h-full"
          dangerouslySetInnerHTML={{ __html: venezuelaFlagSvg }}
        />
        <div className="absolute inset-0 bg-gradient-to-br from-white/60 via-transparent to-white/70" />
        <div
          className="absolute right-10 bottom-8 w-[320px] h-[370px] opacity-[0.06] overflow-hidden [&>svg]:w-full [&>svg]:h-full"
          dangerouslySetInnerHTML={{ __html: fccpvEmblemSvg }}
        />
      </div>

      {/* Franja superior Tricolor */}
      <div className="h-1.5 w-full grid grid-cols-3 relative z-20 shrink-0" aria-hidden="true">
        <div className="bg-[#FFCC00]" />
        <div className="bg-[#00247D]" />
        <div className="bg-[#CF142B]" />
      </div>

      {/* Contenedor central */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-[960px] bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Columna Izquierda Institucional (Fondo Oscuro para el logo horizontal) */}
          <div className="lg:col-span-6 bg-[#0F2942] text-white p-7 sm:p-9 flex flex-col justify-between relative overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute -right-12 -bottom-12 w-64 h-72 opacity-[0.08] overflow-hidden [&>svg]:w-full [&>svg]:h-full"
              dangerouslySetInnerHTML={{ __html: fccpvEmblemSvg }}
            />

            <div className="relative z-10 space-y-6">
              <div>
                <img
                  src="/assets/aistudio/logo-horizontal-fondo-oscuro_513aefed.png"
                  alt="CERTIFICACIONES VE — Software para Contadores Públicos"
                  className="w-full max-w-[340px] h-auto object-contain"
                />
              </div>

              <div className="pt-4 border-t border-white/15 space-y-3">
                <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-white">
                  Plataforma Profesional de Certificaciones de Ingresos
                </h1>
                <p className="text-xs sm:text-[13px] text-slate-200 leading-relaxed">
                  Sistema integral diseñado para Contadores Públicos Colegiados y firmas profesionales en Venezuela. Automatice cálculos multimoneda, documentación probatoria y emisión correlativa con respaldo verificable.
                </p>
              </div>
            </div>

            <div className="relative z-10 mt-8 pt-5 border-t border-white/15 space-y-2.5 text-xs text-slate-200">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#FFCC00] shrink-0" />
                <span>Cálculo en USD y Bolívares conforme a tasas BCV</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#FFCC00] shrink-0" />
                <span>Redacción normativa NIEA 4410 y numeración consecutiva</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#FFCC00] shrink-0" />
                <span>PDF profesional con sello digital, firma y código QR</span>
              </div>
            </div>
          </div>

          {/* Columna Derecha: Formulario de Inicio de Sesión */}
          <div className="lg:col-span-6 p-7 sm:p-9 flex flex-col justify-between bg-white">
            <div className="space-y-6">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0F2942]">
                  {isFirstRunSetup ? 'Configuración Inicial' : 'Portal Profesional'}
                </p>
                <h2 className="text-xl font-bold text-slate-900 mt-1">
                  {isFirstRunSetup ? 'Crear Acceso de Contador' : 'Iniciar Sesión'}
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  {isFirstRunSetup
                    ? 'Defina el usuario y contraseña principal para resguardar los expedientes y certificaciones de su firma.'
                    : 'Ingrese sus credenciales autorizadas para acceder a CERTIFICACIONES VE.'}
                </p>
              </div>

              {errorMsg && (
                <div className="p-3 border border-red-200 bg-red-50 rounded-md text-xs text-red-700 font-medium">
                  {errorMsg}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-username"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Usuario
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-username"
                      type="text"
                      autoComplete="username"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Ej. contador.cpc"
                      className="ui-input w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Contraseña
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={isFirstRunSetup ? 'new-password' : 'current-password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="ui-input w-full pl-9 pr-10 py-2.5 text-xs sm:text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {isFirstRunSetup && (
                  <div>
                    <label
                      htmlFor="login-confirm-password"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Confirmar Contraseña
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="login-confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repita su contraseña"
                        className="ui-input w-full pl-9 pr-3 py-2.5 text-xs sm:text-sm"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="ui-btn-primary w-full py-2.5 px-4 text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {submitting
                    ? 'Verificando acceso...'
                    : isFirstRunSetup
                    ? 'Configurar Acceso e Ingresar'
                    : 'Iniciar Sesión'}
                </button>
              </form>

              {onOpenPublicVerify && (
                <div className="pt-2 flex items-center justify-between text-xs border-t border-slate-100">
                  <span className="text-slate-500">¿Desea validar un certificado?</span>
                  <button
                    type="button"
                    onClick={onOpenPublicVerify}
                    className="inline-flex items-center gap-1.5 font-medium text-[#0F2942] hover:underline cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Verificar Folio</span>
                  </button>
                </div>
              )}
            </div>

            {/* Crédito del Desarrollador */}
            <div className="mt-7 pt-5 border-t border-slate-200 flex flex-col items-center justify-center gap-2 bg-white">
              <span className="text-xs font-semibold text-slate-600">
                Software desarrollado por
              </span>
              <img
                src="/assets/aistudio/1768357353528_36618696.jpg"
                alt="EFAS Freelancer Soluciones Digitales"
                className="h-24 sm:h-28 w-auto object-contain"
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
