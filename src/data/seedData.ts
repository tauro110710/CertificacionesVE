import { AppDatabase, CertificationTemplate, FirmSettings } from '../types';

export const DEFAULT_TEMPLATES: CertificationTemplate[] = [
  {
    id: 'tpl-personales',
    type: 'ingresos_personales',
    name: 'Certificación Estándar de Ingresos Personales (NIEA 4410)',
    normativeRef: 'NIEA 4410 / NIER-VEN',
    headerTitle: 'CERTIFICACIÓN DE INGRESOS PERSONALES',
    bodyTemplate: `Quien suscribe, {{CONTADOR_NOMBRE}}, Contador Público Colegiado, inscrito en el Colegio de Contadores Públicos bajo el número {{CPC_NUMERO}} e Inprecontador {{INPRE_NUMERO}}, actuando en ejercicio independiente de la profesión con domicilio en {{CIUDAD}}, CERTIFICA que ha revisado la documentación financiera y comprobantes probatorios suministrados por el(la) ciudadano(a) {{CLIENTE_NOMBRE}}, titular de la cédula de identidad / RIF {{CLIENTE_IDENTIFICACION}}, domiciliado(a) en {{CLIENTE_DIRECCION}}, dedicado(a) a {{CLIENTE_ACTIVIDAD}}.

Con base en el examen de {{DOCUMENTOS_LISTA}}, se hace constar que durante el período comprendido entre el {{PERIODO_DESDE}} y el {{PERIODO_HASTA}} ({{MESES_CANTIDAD}} meses), el(la) solicitante percibió ingresos netos totales equivalentes a {{MONTO_LETRAS_USD}}, cuyo contravalor conforme a las tasas oficiales del Banco Central de Venezuela (tasa promedio aplicada {{TASA_BCV}}) asciende a {{MONTO_LETRAS_VES}}, lo cual representa un ingreso promedio mensual neto de {{PROMEDIO_MENSUAL_USD}} ({{PROMEDIO_MENSUAL_VES}}).`,
    closingClause:
      'Se expide la presente certificación a solicitud de la parte interesada en {{CIUDAD}}, a los fines de ser presentada ante {{DESTINATARIO}}, en fecha {{FECHA_EMISION}}. La autenticidad de este documento puede verificarse mediante el código QR y número de control impreso.',
    isDefault: true,
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'tpl-comerciales',
    type: 'ingresos_comerciales',
    name: 'Certificación de Ingresos Comerciales — Persona Jurídica / Firma Personal',
    normativeRef: 'NIEA 4410 / Norma Técnica CPC',
    headerTitle: 'CERTIFICACIÓN DE INGRESOS COMERCIALES',
    bodyTemplate: `Yo, {{CONTADOR_NOMBRE}}, Contador Público Colegiado, portador del número de colegiatura {{CPC_NUMERO}}, en mi carácter de profesional independiente de {{FIRMA_NOMBRE}}, CERTIFICO que he procedido a revisar los registros auxiliares de ventas, estados de cuenta bancarios y declaraciones fiscales de la entidad {{CLIENTE_NOMBRE}}, identificada con el RIF {{CLIENTE_IDENTIFICACION}}{{CLIENTE_REPRESENTANTE}}, con domicilio fiscal en {{CLIENTE_DIRECCION}}, cuya actividad económica principal es {{CLIENTE_ACTIVIDAD}}.

De acuerdo con los documentos examinados ({{DOCUMENTOS_LISTA}}), los ingresos brutos operacionales generados durante el período del {{PERIODO_DESDE}} al {{PERIODO_HASTA}} totalizaron {{MONTO_BRUTO_USD}} ({{MONTO_BRUTO_VES}}), y una vez deducidos los costos y gastos operativos documentados, resulta un ingreso neto comercial de {{MONTO_LETRAS_USD}}, equivalente a {{MONTO_LETRAS_VES}} (tasa BCV aplicada {{TASA_BCV}}), con un promedio mensual neto de {{PROMEDIO_MENSUAL_USD}}.`,
    closingClause:
      'Certificación emitida conforme a los procedimientos de compilación y atestiguamiento vigentes ({{NORMATIVA}}), para ser consignada ante {{DESTINATARIO}} en {{CIUDAD}}, el {{FECHA_EMISION}}.',
    isDefault: true,
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'tpl-honorarios',
    type: 'honorarios_profesionales',
    name: 'Certificación de Honorarios Profesionales Independientes',
    normativeRef: 'NIEA 4410',
    headerTitle: 'CERTIFICACIÓN DE HONORARIOS PROFESIONALES',
    bodyTemplate: `Quien suscribe, {{CONTADOR_NOMBRE}}, Contador Público Colegiado {{CPC_NUMERO}}, hace constar que ha verificado los comprobantes de retención, facturas emitidas, contratos de prestación de servicios y abonos bancarios presentados por el(la) profesional {{CLIENTE_NOMBRE}}, portador(a) del documento {{CLIENTE_IDENTIFICACION}}, en ejercicio de su actividad de {{CLIENTE_ACTIVIDAD}}.

Del análisis de {{DOCUMENTOS_LISTA}}, se evidencia que en el lapso comprendido desde el {{PERIODO_DESDE}} hasta el {{PERIODO_HASTA}} ({{MESES_CANTIDAD}} meses), el(la) profesional devengó honorarios netos equivalentes a {{MONTO_LETRAS_USD}}, correspondientes a {{MONTO_LETRAS_VES}} según la tasa oficial BCV aplicada ({{TASA_BCV}}), alcanzando un promedio mensual de {{PROMEDIO_MENSUAL_USD}}.`,
    closingClause:
      'La presente certificación se emite a petición del interesado para fines bancarios, crediticios o administrativos ante {{DESTINATARIO}}, en {{CIUDAD}}, el {{FECHA_EMISION}}.',
    isDefault: true,
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'tpl-alquiler',
    type: 'ingresos_alquiler',
    name: 'Certificación de Ingresos por Arrendamiento / Alquiler',
    normativeRef: 'NIEA 4410',
    headerTitle: 'CERTIFICACIÓN DE INGRESOS POR ARRENDAMIENTO',
    bodyTemplate: `El suscrito, {{CONTADOR_NOMBRE}}, Contador Público Colegiado N° {{CPC_NUMERO}}, CERTIFICA haber revisado los contratos de arrendamiento vigentes, recibos de canon mensual y movimientos bancarios correspondientes a {{CLIENTE_NOMBRE}}, identificado(a) con {{CLIENTE_IDENTIFICACION}}, domiciliado(a) en {{CLIENTE_DIRECCION}}.

Con fundamento en {{DOCUMENTOS_LISTA}}, se determina que por concepto de cánones de arrendamiento percibidos durante el período del {{PERIODO_DESDE}} al {{PERIODO_HASTA}}, el(la) arrendador(a) obtuvo ingresos netos totales por la suma de {{MONTO_LETRAS_USD}}, equivalentes a {{MONTO_LETRAS_VES}} (tasa BCV {{TASA_BCV}}), lo que equivale a un ingreso mensual promedio de {{PROMEDIO_MENSUAL_USD}}.`,
    closingClause:
      'Certificado expedido en {{CIUDAD}}, el {{FECHA_EMISION}}, para ser presentado ante {{DESTINATARIO}}.',
    isDefault: true,
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'tpl-promedio',
    type: 'promedio_mensual',
    name: 'Certificación de Promedio Mensual de Ingresos',
    normativeRef: 'NIEA 4410 / Criterios Bancarios',
    headerTitle: 'CERTIFICACIÓN DE PROMEDIO MENSUAL DE INGRESOS',
    bodyTemplate: `Quien suscribe, {{CONTADOR_NOMBRE}}, Contador Público Colegiado {{CPC_NUMERO}}, CERTIFICA que ha efectuado el cálculo y verificación del promedio mensual de ingresos percibidos por {{CLIENTE_NOMBRE}}, titular de {{CLIENTE_IDENTIFICACION}}, cuya actividad económica es {{CLIENTE_ACTIVIDAD}}.

Sobre la base de {{DOCUMENTOS_LISTA}}, evaluados durante un horizonte de {{MESES_CANTIDAD}} meses (desde el {{PERIODO_DESDE}} hasta el {{PERIODO_HASTA}}), el total acumulado neto asciende a {{MONTO_NETO_USD}} ({{MONTO_NETO_VES}}), estableciéndose un PROMEDIO MENSUAL CERTIFICADO de {{PROMEDIO_MENSUAL_USD}}, equivalente a {{PROMEDIO_MENSUAL_VES}} conforme a la tasa BCV aplicable ({{TASA_BCV}}).`,
    closingClause:
      'Se emite la presente en {{CIUDAD}} a los {{FECHA_EMISION}}, para ser presentada ante {{DESTINATARIO}}, sin que constituya auditoría de estados financieros.',
    isDefault: true,
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
];

/**
 * Configuración inicial de una instalación nueva: la firma, el contador, las
 * tasas, los clientes y los expedientes se cargan desde la interfaz. No se
 * incluyen datos de ejemplo para que la instalación quede limpia y lista para
 * producción desde el primer arranque.
 */
export const PRODUCTION_SETTINGS: FirmSettings = {
  firmName: '',
  firmRif: '',
  accountantName: '',
  cpcNumber: '',
  inpreNumber: '',
  specialty: 'Contador Público Colegiado',
  city: '',
  address: '',
  phone: '',
  email: '',
  numberPrefix: 'CERT',
  nextSequence: 1,
  numberPadding: 4,
  signatureDataUrl: '',
  stampConfig: {
    shape: 'circular',
    inkColor: '#5b1220',
    topText: 'CONTADOR PÚBLICO COLEGIADO',
    centerText: '',
    bottomText: '',
    customStampDataUrl: '',
  },
};

export const INITIAL_SEED_DB: AppDatabase = {
  settings: PRODUCTION_SETTINGS,
  rates: [],
  templates: DEFAULT_TEMPLATES,
  clients: [],
  certifications: [],
  auditLogs: [],
};
