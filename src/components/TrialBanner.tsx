import React, { useEffect, useState } from 'react';
import { Clock3 } from 'lucide-react';

export const TrialBanner: React.FC<{ expiresAt: string }> = ({ expiresAt }) => {
  const [remaining, setRemaining] = useState('');
  useEffect(() => {
    const update = () => {
      const ms = Math.max(0, Date.parse(expiresAt) - Date.now());
      const h = Math.floor(ms / 3600000);
      const m = Math.floor((ms % 3600000) / 60000);
      const sec = Math.floor((ms % 60000) / 1000);
      setRemaining(`${h}h ${String(m).padStart(2, '0')}m ${String(sec).padStart(2, '0')}s`);
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [expiresAt]);
  return (
    <div className="no-print fixed z-[100] bottom-4 right-4 max-w-[calc(100vw-2rem)] rounded-xl bg-amber-100 border border-amber-300 shadow-lg px-4 py-3 text-amber-950">
      <div className="flex items-center gap-2 text-xs font-semibold"><Clock3 className="h-4 w-4" /> Prueba gratuita · {remaining} restantes</div>
      <p className="mt-1 text-[10px]">48 horas de uso. Sin cobros automáticos.</p>
    </div>
  );
};
