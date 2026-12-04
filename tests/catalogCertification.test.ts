import test from 'node:test';
import assert from 'node:assert/strict';
import {CERTIFICATION_CATALOG,validateCatalogData,calculateCatalogSummary} from '../src/data/certificationCatalog';
import {parseMoneyInput,formatMoneyInput} from '../src/utils/calculations';

test('catálogo PN/PJ contiene las once fichas solicitadas con códigos únicos',()=>{
 const codes=CERTIFICATION_CATALOG.map(x=>x.code);
 assert.equal(codes.length,11);
 assert.equal(new Set(codes).size,11);
 for(const code of ['PN-ING-MENS','PN-ING-ANUAL','PN-BAL-PERS','PN-ORIG-FOND','PN-SOLV-ECON','PJ-INV-CONST','PJ-COMP-EEFF','PJ-PROC-CONV','PJ-COMISARIO','PJ-MOV-INV','PJ-RET-TRIB'])assert.ok(codes.includes(code));
 assert.equal(CERTIFICATION_CATALOG.filter(x=>x.party==='natural').length,5);
 assert.equal(CERTIFICATION_CATALOG.filter(x=>x.party==='juridica').length,6);
});

test('la validación señala campos obligatorios incompletos',()=>{
 const entry=CERTIFICATION_CATALOG.find(x=>x.code==='PN-ORIG-FOND')!;
 assert.ok(validateCatalogData(entry,{}).some(x=>x.includes('Monto de operación')));
 assert.deepEqual(validateCatalogData(entry,{amount:100,purpose:'Compra',period:'2026',recipient:'Banco',sources:[{source:'Ahorro',date:'2026-12-01',amount:100,document:'Extracto'}]}),[]);
});

test('balance personal calcula patrimonio con activos y pasivos detallados',()=>{
 const entry=CERTIFICATION_CATALOG.find(x=>x.code==='PN-BAL-PERS')!;
 const out=calculateCatalogSummary(entry,{assets:[{book:'500',market:'700'}],debts:[{balance:'120'}],cash:50,receivables:10,investments:20});
 assert.equal(out.find(x=>x.label==='Patrimonio neto de apoyo')?.value,460);
});

test('movimientos de inventario calcula saldo y reporta diferencia contra conteo final',()=>{
 const entry=CERTIFICATION_CATALOG.find(x=>x.code==='PJ-MOV-INV')!;
 const out=calculateCatalogSummary(entry,{items:[{opening:'20',entries:'8',exits:'5',closing:'22',unitCost:'4'}]});
 assert.equal(out.find(x=>x.label==='Existencia final calculada')?.value,23);
 assert.equal(out.find(x=>x.label==='Diferencia calculada − capturada')?.value,1);
});

test('las tablas obligatorias rechazan filas vacías y permiten omitir tablas opcionales',()=>{
 const entry=CERTIFICATION_CATALOG.find(x=>x.code==='PN-BAL-PERS')!;
 const emptyAssets=validateCatalogData(entry,{cutoff:'2026-12-01',assets:[{category:'',description:'',book:'',market:'',support:''}],notes:'criterio'});
 assert.ok(emptyAssets.some(x=>x.includes('columnas obligatorias')));
 const validAssets=validateCatalogData(entry,{cutoff:'2026-12-01',assets:[{category:'Vivienda',description:'Casa',book:'100',market:'120',support:'Título'}],debts:[],notes:'criterio'});
 assert.deepEqual(validAssets,[]);
});

test('compilación EEFF ofrece comprobación de cuadre y resultado de apoyo',()=>{
 const entry=CERTIFICATION_CATALOG.find(x=>x.code==='PJ-COMP-EEFF')!;
 const out=calculateCatalogSummary(entry,{position:[{group:'Activo',current:100},{group:'Pasivo',current:40},{group:'Patrimonio',current:60}],results:[{group:'Ingreso',current:90},{group:'Gasto',current:30}]});
 assert.equal(out.find(x=>x.label.includes('Diferencia de cuadre'))?.value,0);
 assert.equal(out.find(x=>x.label.includes('Ingresos − gastos'))?.value,60);
});

test('normaliza importes con formato venezolano y estadounidense sin incrementadores',()=>{
 assert.equal(parseMoneyInput('12345.50'),12345.5);
 assert.equal(parseMoneyInput('12.345,50'),12345.5);
 assert.equal(parseMoneyInput('12,345.50'),12345.5);
 assert.equal(parseMoneyInput('12345,50'),12345.5);
 assert.equal(parseMoneyInput('12.345'),12345);
 assert.equal(formatMoneyInput('12345.50'),'12.345,50');
 assert.equal(formatMoneyInput('12.345,50'),'12.345,50');
 assert.equal(parseMoneyInput('874.7321',4),874.7321);
 assert.equal(parseMoneyInput('874,7321',4),874.7321);
 assert.equal(formatMoneyInput('874.7321',4),'874,7321');
});

test('el cálculo del catálogo acepta importes pegados en formato USD y venezolano',()=>{
 const entry=CERTIFICATION_CATALOG.find(x=>x.code==='PN-ORIG-FOND')!;
 const out=calculateCatalogSummary(entry,{amount:'12345.50',sources:[{source:'Ahorro',amount:'12.345,50'}]});
 assert.equal(out.find(x=>x.label==='Fuentes identificadas')?.value,12345.5);
 assert.equal(out.find(x=>x.label==='Diferencia fuentes − operación')?.value,0);
});
