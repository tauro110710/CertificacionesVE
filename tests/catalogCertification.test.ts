import test from 'node:test';
import assert from 'node:assert/strict';
import {CERTIFICATION_CATALOG,validateCatalogData,calculateCatalogSummary} from '../src/data/certificationCatalog';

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
 assert.deepEqual(validateCatalogData(entry,{amount:100,purpose:'Compra',period:'2026',recipient:'Banco',sources:[{source:'Ahorro',amount:100}]}),[]);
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

test('compilación EEFF ofrece comprobación de cuadre y resultado de apoyo',()=>{
 const entry=CERTIFICATION_CATALOG.find(x=>x.code==='PJ-COMP-EEFF')!;
 const out=calculateCatalogSummary(entry,{position:[{group:'Activo',current:100},{group:'Pasivo',current:40},{group:'Patrimonio',current:60}],results:[{group:'Ingreso',current:90},{group:'Gasto',current:30}]});
 assert.equal(out.find(x=>x.label.includes('Diferencia de cuadre'))?.value,0);
 assert.equal(out.find(x=>x.label.includes('Ingresos − gastos'))?.value,60);
});
