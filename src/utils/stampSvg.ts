import { StampConfig } from '../types';

export function buildStampSvgString(config: StampConfig, accountantName: string, cpcNumber: string): string {
  const color = config.inkColor || '#1e3a8a';
  const top = (config.topText || 'CONTADOR PÚBLICO COLEGIADO').toUpperCase();
  const center = (config.centerText || accountantName).toUpperCase();
  const bottom = (config.bottomText || cpcNumber).toUpperCase();

  if (config.shape === 'rectangular') {
    return `
<svg xmlns="http://www.w3.org/2000/svg" width="320" height="140" viewBox="0 0 320 140">
  <rect x="6" y="6" width="308" height="128" rx="8" fill="none" stroke="${color}" stroke-width="3.5" opacity="0.9"/>
  <rect x="13" y="13" width="294" height="114" rx="5" fill="none" stroke="${color}" stroke-width="1.2" opacity="0.75"/>
  <text x="160" y="40" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="12" font-weight="700" letter-spacing="1.5" fill="${color}">${escapeXml(top)}</text>
  <line x1="36" y1="50" x2="284" y2="50" stroke="${color}" stroke-width="1" opacity="0.5"/>
  <text x="160" y="77" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="14" font-weight="700" fill="${color}">${escapeXml(truncate(center, 28))}</text>
  <line x1="36" y1="90" x2="284" y2="90" stroke="${color}" stroke-width="1" opacity="0.5"/>
  <text x="160" y="113" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="13" font-weight="700" letter-spacing="1.2" fill="${color}">${escapeXml(bottom)}</text>
</svg>`.trim();
  }

  // Circular classic CPA wet-ink seal
  return `
<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">
  <defs>
    <path id="topArc" d="M 38,120 A 82,82 0 1,1 202,120" />
    <path id="bottomArc" d="M 205,126 A 85,85 0 0,1 35,126" />
  </defs>
  <circle cx="120" cy="120" r="108" fill="none" stroke="${color}" stroke-width="3.5" opacity="0.9"/>
  <circle cx="120" cy="120" r="100" fill="none" stroke="${color}" stroke-width="1.2" opacity="0.7"/>
  <circle cx="120" cy="120" r="66" fill="none" stroke="${color}" stroke-width="1.2" opacity="0.7"/>
  <text font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="11.5" font-weight="700" letter-spacing="1.8" fill="${color}">
    <textPath href="#topArc" startOffset="50%" text-anchor="middle">${escapeXml(truncate(top, 30))}</textPath>
  </text>
  <text font-family="JetBrains Mono, monospace" font-size="11" font-weight="700" letter-spacing="1.5" fill="${color}">
    <textPath href="#bottomArc" startOffset="50%" text-anchor="middle">${escapeXml(truncate(bottom, 24))}</textPath>
  </text>
  <text x="120" y="108" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="10.5" font-weight="700" fill="${color}">REPÚBLICA BOLIVARIANA</text>
  <text x="120" y="123" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="11" font-weight="700" fill="${color}">${escapeXml(truncate(center, 20))}</text>
  <text x="120" y="140" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" font-weight="600" fill="${color}">CERTIFICACIÓN</text>
</svg>`.trim();
}

export async function renderStampToPngDataUrl(
  config: StampConfig,
  accountantName: string,
  cpcNumber: string
): Promise<string> {
  if (config.customStampDataUrl) {
    return config.customStampDataUrl;
  }

  const svgStr = buildStampSvgString(config, accountantName, cpcNumber);
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await loadImage(url);
    const canvas = document.createElement('canvas');
    const scale = 2;
    canvas.width = img.width * scale;
    canvas.height = img.height * scale;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
    }
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncate(str: string, max: number): string {
  return str.length > max ? str.slice(0, max - 1) + '…' : str;
}
