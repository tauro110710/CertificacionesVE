const UNIDADES = [
  '',
  'UN',
  'DOS',
  'TRES',
  'CUATRO',
  'CINCO',
  'SEIS',
  'SIETE',
  'OCHO',
  'NUEVE',
];

const ESPECIALES = [
  'DIEZ',
  'ONCE',
  'DOCE',
  'TRECE',
  'CATORCE',
  'QUINCE',
  'DIECISÉIS',
  'DIECISIETE',
  'DIECIOCHO',
  'DIECINUEVE',
];

const DECENAS = [
  '',
  'DIEZ',
  'VEINTE',
  'TREINTA',
  'CUARENTA',
  'CINCUENTA',
  'SESENTA',
  'SETENTA',
  'OCHENTA',
  'NOVENTA',
];

const CENTENAS = [
  '',
  'CIENTO',
  'DOSCIENTOS',
  'TRESCIENTOS',
  'CUATROCIENTOS',
  'QUINIENTOS',
  'SEISCIENTOS',
  'SETECIENTOS',
  'OCHOCIENTOS',
  'NOVECIENTOS',
];

function convertirGrupo(n: number): string {
  if (n === 0) return '';
  if (n === 100) return 'CIEN';

  const c = Math.floor(n / 100);
  const resto = n % 100;
  let texto = CENTENAS[c];

  if (resto === 0) return texto;
  if (texto) texto += ' ';

  if (resto < 10) {
    texto += UNIDADES[resto];
  } else if (resto >= 10 && resto < 20) {
    texto += ESPECIALES[resto - 10];
  } else if (resto >= 20 && resto < 30) {
    if (resto === 20) {
      texto += 'VEINTE';
    } else {
      const u = resto % 10;
      const veintiMap: Record<number, string> = {
        1: 'VEINTIÚN',
        2: 'VEINTIDÓS',
        3: 'VEINTITRÉS',
        4: 'VEINTICUATRO',
        5: 'VEINTICINCO',
        6: 'VEINTISÉIS',
        7: 'VEINTISIETE',
        8: 'VEINTIOCHO',
        9: 'VEINTINUEVE',
      };
      texto += veintiMap[u] || '';
    }
  } else {
    const d = Math.floor(resto / 10);
    const u = resto % 10;
    texto += DECENAS[d];
    if (u > 0) {
      texto += ` Y ${UNIDADES[u]}`;
    }
  }

  return texto;
}

export function numeroALetras(numero: number): string {
  const entero = Math.floor(Math.abs(numero));
  if (entero === 0) return 'CERO';

  const millones = Math.floor(entero / 1_000_000);
  const miles = Math.floor((entero % 1_000_000) / 1_000);
  const cientos = entero % 1_000;

  const partes: string[] = [];

  if (millones > 0) {
    if (millones === 1) {
      partes.push('UN MILLÓN');
    } else {
      partes.push(`${convertirGrupo(millones)} MILLONES`);
    }
  }

  if (miles > 0) {
    if (miles === 1) {
      partes.push('MIL');
    } else {
      partes.push(`${convertirGrupo(miles)} MIL`);
    }
  }

  if (cientos > 0) {
    partes.push(convertirGrupo(cientos));
  }

  let resultado = partes.join(' ').trim();
  // Ajuste gramatical si termina en UNO cuando corresponde, aunque para moneda ("UN DÓLAR" / "VEINTIÚN") usamos UN.
  if (millones > 0 && miles === 0 && cientos === 0) {
    resultado += ' DE';
  }
  return resultado;
}

export function formatUSD(value: number): string {
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatVES(value: number): string {
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatRate(value: number): string {
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  }).format(Number.isFinite(value) ? value : 0);
}

export function montoEnLetrasUSD(amount: number): string {
  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
  const entero = Math.floor(rounded);
  const centavos = Math.round((rounded - entero) * 100);
  const centavosStr = String(centavos).padStart(2, '0');
  const unidad = entero === 1 ? 'DÓLAR DE LOS ESTADOS UNIDOS DE AMÉRICA' : 'DÓLARES DE LOS ESTADOS UNIDOS DE AMÉRICA';
  return `${numeroALetras(entero)} ${unidad} CON ${centavosStr}/100 (USD ${formatUSD(rounded)})`;
}

export function montoEnLetrasVES(amount: number): string {
  const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
  const entero = Math.floor(rounded);
  const centavos = Math.round((rounded - entero) * 100);
  const centavosStr = String(centavos).padStart(2, '0');
  const unidad = entero === 1 ? 'BOLÍVAR' : 'BOLÍVARES';
  return `${numeroALetras(entero)} ${unidad} CON ${centavosStr}/100 (Bs. ${formatVES(rounded)})`;
}

export function formatDateSpanish(dateStr: string): string {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const months = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
  ];
  return `${d} de ${months[m - 1]} de ${y}`;
}
