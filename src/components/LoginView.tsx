import React, { useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, ShieldCheck, User } from 'lucide-react';
import { AuthStatus, AuthUser } from '../types';
import { buildFccpvEmblemSvg } from '../utils/fccpvEmblem';

interface LoginViewProps {
  authStatus: AuthStatus;
  onAuthenticated: (token: string, user: AuthUser) => void;
  onOpenPublicVerify?: () => void;
}

const FEATURES = [
  'Cálculo multimoneda conforme a tasas BCV',
  'Redacción normativa NIEA 4410',
  'Folio correlativo con sello, firma y QR',
];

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

  const fieldClass =
    'peer w-full bg-transparent border-0 border-b border-[#D9B96A]/30 focus:border-[#F0D492] focus:ring-0 outline-none py-2.5 pl-8 pr-9 text-sm text-[#FBF3E6] placeholder:text-[#E4C9A8]/35 transition-colors duration-200';
  const labelClass =
    'block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#E3C583]/80 mb-1.5';

  return (
    <div
      className="relative min-h-screen w-full overflow-hidden flex flex-col"
      style={{
        background:
          'radial-gradient(120% 90% at 12% 0%, #6E1428 0%, #4B0D1D 38%, #2B0713 68%, #1B040C 100%)',
      }}
    >
      {/* Brillos dorados difusos */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 -left-32 h-[520px] w-[520px] rounded-full opacity-[0.22] blur-[110px]"
        style={{ background: 'radial-gradient(circle, #E8C46B 0%, transparent 68%)' }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-52 -right-24 h-[560px] w-[560px] rounded-full opacity-[0.16] blur-[120px]"
        style={{ background: 'radial-gradient(circle, #B8862F 0%, transparent 70%)' }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.35]"
        style={{
          background:
            'linear-gradient(115deg, transparent 0%, rgba(255,255,255,0.045) 46%, transparent 60%)',
        }}
      />

      {/* Escudo institucional de agua */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[640px] opacity-[0.07] overflow-hidden [&>svg]:w-full [&>svg]:h-full"
        dangerouslySetInnerHTML={{ __html: fccpvEmblemSvg }}
      />

      {/* Marco fino dorado */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-3 sm:inset-5 border border-[#D9B96A]/15"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-3 sm:inset-5"
        style={{
          background:
            'linear-gradient(#E8C46B, #E8C46B) top left / 34px 1px no-repeat, linear-gradient(#E8C46B, #E8C46B) top left / 1px 34px no-repeat, linear-gradient(#E8C46B, #E8C46B) bottom right / 34px 1px no-repeat, linear-gradient(#E8C46B, #E8C46B) bottom right / 1px 34px no-repeat',
          opacity: 0.5,
        }}
      />

      {/* Contenido */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 py-10 sm:py-12">
        {/* Enunciado institucional */}
        <div className="w-full max-w-[430px] mb-8 flex items-center justify-center gap-3">
          <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#D9B96A]/50" />
          <span className="text-[9px] font-semibold uppercase tracking-[0.26em] text-[#E3C583]/75 text-center leading-relaxed">
            Contadores Públicos · Venezuela
          </span>
          <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#D9B96A]/50" />
        </div>

        {/* Tarjeta */}
        <div className="relative w-full max-w-[430px]">
          {/* Sello */}
          <div className="relative z-20 mx-auto -mb-9 flex h-[74px] w-[74px] items-center justify-center rounded-full border border-[#D9B96A]/55 bg-[#2B0713] shadow-[0_0_0_5px_rgba(43,7,19,1),0_18px_40px_-12px_rgba(0,0,0,0.9)]">
            <div
              className="h-[38px] w-[33px] [&>svg]:w-full [&>svg]:h-full"
              dangerouslySetInnerHTML={{ __html: fccpvEmblemSvg }}
            />
          </div>

          <div className="relative border border-[#D9B96A]/25 bg-[#20060E]/78 px-6 pb-8 pt-14 sm:px-9 sm:pb-9 backdrop-blur-md shadow-[0_40px_90px_-30px_rgba(0,0,0,0.95)]">
            <span
              aria-hidden="true"
              className="absolute left-0 right-0 top-0 h-px bg-gradient-to-r from-transparent via-[#E8C46B]/80 to-transparent"
            />

            <div className="text-center">
              <h1
                className="text-[26px] leading-tight text-[#FBF3E6]"
                style={{ fontFamily: 'var(--font-serif)', letterSpacing: '-0.01em' }}
              >
                {isFirstRunSetup ? 'Configuración Inicial' : 'Portal del Contador'}
              </h1>
              <p className="mx-auto mt-2 max-w-[300px] text-[11px] leading-relaxed text-[#E6CDB8]/65">
                {isFirstRunSetup
                  ? 'Defina las credenciales del contador responsable para resguardar expedientes y folios emitidos.'
                  : 'Acceso restringido al profesional autorizado de la firma.'}
              </p>
              <div className="mx-auto mt-5 flex items-center justify-center gap-2">
                <span className="h-px w-8 bg-[#D9B96A]/40" />
                <span className="h-1 w-1 rotate-45 bg-[#E8C46B]/70" />
                <span className="h-px w-8 bg-[#D9B96A]/40" />
              </div>
            </div>

            {errorMsg && (
              <div className="mt-5 flex items-start gap-2 border-l-2 border-[#E8A3A3] bg-[#7A1428]/45 px-3 py-2.5">
                <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0 text-[#F3C7C7]" />
                <p className="text-[11px] leading-relaxed text-[#FBE7E7]">{errorMsg}</p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              <div>
                <label htmlFor="login-username" className={labelClass}>
                  Usuario
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-0 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#D9B96A]/70" />
                  <input
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Ej. contador.cpc"
                    className={fieldClass}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className={labelClass}>
                  Contraseña
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-0 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#D9B96A]/70" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isFirstRunSetup ? 'new-password' : 'current-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={fieldClass}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    className="absolute right-0 top-1/2 -translate-y-1/2 p-1 text-[#D9B96A]/60 hover:text-[#F0D492] transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {isFirstRunSetup && (
                <div>
                  <label htmlFor="login-confirm-password" className={labelClass}>
                    Confirmar contraseña
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-0 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#D9B96A]/70" />
                    <input
                      id="login-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repita su contraseña"
                      className={fieldClass}
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="group relative mt-2 flex w-full items-center justify-center gap-2 overflow-hidden px-4 py-3.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[#2B0713] transition-all duration-300 cursor-pointer disabled:cursor-wait disabled:opacity-70"
                style={{
                  background:
                    'linear-gradient(100deg, #C29B44 0%, #F0D492 32%, #FFF1C9 50%, #E8C46B 68%, #B98F3A 100%)',
                  boxShadow: '0 12px 30px -12px rgba(232,196,107,0.55)',
                }}
              >
                <span className="relative z-10">
                  {submitting
                    ? 'Verificando…'
                    : isFirstRunSetup
                    ? 'Configurar acceso'
                    : 'Iniciar sesión'}
                </span>
                {!submitting && (
                  <ArrowRight className="relative z-10 h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1" />
                )}
                <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/50 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
              </button>
            </form>

            {onOpenPublicVerify && (
              <button
                type="button"
                onClick={onOpenPublicVerify}
                className="mt-5 flex w-full items-center justify-center gap-1.5 border-t border-[#D9B96A]/15 pt-4 text-[10.5px] font-medium uppercase tracking-[0.14em] text-[#E3C583]/80 hover:text-[#F0D492] transition-colors cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Verificar autenticidad de folio</span>
              </button>
            )}
          </div>
        </div>

        {/* Puntos de valor */}
        <div className="mt-8 w-full max-w-[430px] hidden sm:flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          {FEATURES.map((item) => (
            <span
              key={item}
              className="flex items-center gap-1.5 text-[10px] tracking-wide text-[#E6CDB8]/45"
            >
              <span className="h-1 w-1 rotate-45 bg-[#D9B96A]/60" />
              {item}
            </span>
          ))}
        </div>
      </div>

      {/* Pie institucional */}
      <footer className="relative z-10 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 border-t border-[#D9B96A]/25 bg-white px-5 py-2.5">
        <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[#6B1028]/60">
          Software desarrollado por
        </span>
        <img
          src="/assets/aistudio/1768357353528_36618696.jpg"
          alt="EFAS Freelancer Soluciones Digitales"
          className="h-10 w-auto object-contain"
        />
        <span className="text-[9px] uppercase tracking-[0.18em] text-slate-400">
          © {new Date().getFullYear()} Certificaciones VE
        </span>
      </footer>
    </div>
  );
};
