export function buildFccpvEmblemSvg(options?: { monochrome?: boolean; fixedPx?: boolean }): string {
  const mono = options?.monochrome ?? false;
  const fixedPx = options?.fixedPx ?? false;
  const shieldFill = mono ? '#334155' : '#8B1A22';
  const shieldInner = mono ? '#475569' : '#A3202A';
  const borderCol = mono ? '#0F172A' : '#111827';
  const goldCol = mono ? '#0F172A' : '#EAB308';
  const goldDark = mono ? '#1E293B' : '#B45309';
  const mapFill = mono ? '#CBD5E1' : '#FDE68A';
  const textCol = mono ? '#0F172A' : '#FFFFFF';
  const ribbonFill = mono ? '#1E293B' : '#111827';
  const sizeAttrs = fixedPx ? 'width="260" height="300"' : 'width="100%" height="100%"';

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 300" ${sizeAttrs} style="display:block;">
  <!-- Corona / Arco Superior -->
  <path d="M 34,54 Q 130,14 226,54 L 222,82 Q 130,44 38,82 Z" fill="${ribbonFill}" stroke="${goldCol}" stroke-width="2"/>
  <text x="130" y="49" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="11.5" font-weight="700" letter-spacing="1.2" fill="${goldCol}">FEDERACIÓN DE COLEGIOS DE</text>
  <text x="130" y="66" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="12" font-weight="800" letter-spacing="0.8" fill="#FFFFFF">CONTADORES PÚBLICOS</text>

  <!-- Escudo Heraldico Oficial -->
  <path d="M 42,82 L 218,82 L 218,176 C 218,232 172,266 130,284 C 88,266 42,232 42,176 Z" fill="${shieldFill}" stroke="${borderCol}" stroke-width="6" stroke-linejoin="round"/>
  <path d="M 50,90 L 210,90 L 210,174 C 210,224 168,255 130,272 C 92,255 50,224 50,174 Z" fill="none" stroke="${goldCol}" stroke-width="1.8" opacity="0.85"/>

  <!-- Líneas radiales simbólicas -->
  <g stroke="${shieldInner}" stroke-width="1.4" opacity="0.7">
    <line x1="130" y1="180" x2="60" y2="105"/>
    <line x1="130" y1="180" x2="90" y2="95"/>
    <line x1="130" y1="180" x2="170" y2="95"/>
    <line x1="130" y1="180" x2="200" y2="105"/>
    <line x1="130" y1="180" x2="55" y2="155"/>
    <line x1="130" y1="180" x2="205" y2="155"/>
  </g>

  <!-- Silueta estilizada del Mapa de Venezuela -->
  <path d="M 78,128 L 96,118 L 116,122 L 138,116 L 166,120 L 184,132 L 194,148 L 184,166 L 176,184 L 164,198 L 152,216 L 134,214 L 122,202 L 106,198 L 92,186 L 80,168 L 72,150 Z"
    fill="${mapFill}" opacity="0.28" stroke="${goldCol}" stroke-width="1.5" stroke-linejoin="round"/>

  <!-- Caduceo de Hermes / Mercurio -->
  <!-- Vara central -->
  <rect x="126.5" y="108" width="7" height="134" rx="3.5" fill="${goldCol}" stroke="${goldDark}" stroke-width="1"/>
  <circle cx="130" cy="105" r="7" fill="${goldCol}" stroke="${goldDark}" stroke-width="1.2"/>

  <!-- Alas del Caduceo -->
  <path d="M 126,122 C 102,102 74,104 62,118 C 76,122 92,126 108,132 C 88,128 74,130 68,138 C 84,138 104,138 126,136 Z"
    fill="${goldCol}" stroke="${goldDark}" stroke-width="1"/>
  <path d="M 134,122 C 158,102 186,104 198,118 C 184,122 168,126 152,132 C 172,128 186,130 192,138 C 176,138 156,138 134,136 Z"
    fill="${goldCol}" stroke="${goldDark}" stroke-width="1"/>

  <!-- Serpientes entrelazadas -->
  <path d="M 118,132 C 96,144 156,158 148,176 C 142,190 106,194 114,210 C 120,222 138,224 132,236"
    fill="none" stroke="${textCol}" stroke-width="4.2" stroke-linecap="round"/>
  <path d="M 142,132 C 164,144 104,158 112,176 C 118,190 154,194 146,210 C 140,222 122,224 128,236"
    fill="none" stroke="${goldCol}" stroke-width="3.6" stroke-linecap="round"/>

  <!-- Banda Inferior -->
  <path d="M 44,242 Q 130,264 216,242 L 210,270 Q 130,290 50,270 Z" fill="${ribbonFill}" stroke="${goldCol}" stroke-width="1.8"/>
  <text x="130" y="262" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="11.5" font-weight="800" letter-spacing="1.4" fill="#FFFFFF">DE VENEZUELA</text>
  <text x="130" y="277" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9" font-weight="700" letter-spacing="1" fill="${goldCol}">FCCPV · 27 DE SEPTIEMBRE</text>
</svg>`.trim();
}

export function buildVenezuelanFlagWatermarkSvg(): string {
  // 8 estrellas en arco sobre la franja azul
  const stars: string[] = [];
  const cx = 600;
  const cy = 505;
  const radius = 190;
  for (let i = 0; i < 8; i++) {
    const angleDeg = -142 + i * (104 / 7);
    const rad = (angleDeg * Math.PI) / 180;
    const x = cx + radius * Math.cos(rad);
    const y = cy + radius * Math.sin(rad);
    stars.push(
      `<polygon points="0,-12 3.5,-4 12,-4 5,1.5 7.5,10 0,5 -7.5,10 -5,1.5 -12,-4 -3.5,-4" transform="translate(${x.toFixed(1)}, ${y.toFixed(1)})" fill="#FFFFFF" opacity="0.85"/>`
    );
  }

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 720" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" style="display:block;">
  <rect x="0" y="0" width="1200" height="240" fill="#FFCC00"/>
  <rect x="0" y="240" width="1200" height="240" fill="#00247D"/>
  <rect x="0" y="480" width="1200" height="240" fill="#CF142B"/>
  ${stars.join('\n  ')}
</svg>`.trim();
}

export async function renderFccpvWatermarkPng(opacity = 0.065): Promise<string> {
  const svgStr = buildFccpvEmblemSvg({ monochrome: false, fixedPx: true });
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = 260;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.globalAlpha = opacity;
      ctx.drawImage(img, 0, 0, 260, 300);
    }
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}
