import test from 'node:test';
import assert from 'node:assert/strict';
import {findRateForDate,recalculateIncomeItems,computeMonthsCount,parseMoneyInput,formatMoneyInput} from '../src/utils/calculations';
import type {ExchangeRate,IncomeLineItem} from '../src/types';

const rates:ExchangeRate[]=[
{id:'r1',date:'2026-01-01',usdToVes:50,source:'BCV Oficial'},
{id:'r2',date:'2026-01-10',usdToVes:60,source:'BCV Oficial'},
];
const item:IncomeLineItem={id:'i1',periodLabel:'Enero',date:'2026-01-10',concept:'Ingreso',originalCurrency:'USD',originalAmount:100,appliedRate:0,rateDate:'',usdEquivalent:0,vesEquivalent:0,deductionAmount:10,deductionUsd:0,deductionVes:0};

test('findRateForDate returns zero when no exchange-rate history exists',()=>{
  const rate=findRateForDate([],'2026-01-10');
  assert.equal(rate.usdToVes,0);
  assert.equal(rate.date,'2026-01-10');
});

test('findRateForDate selects exact rate or latest prior, never future',()=>{
  assert.equal(findRateForDate(rates,'2026-01-10').usdToVes,60);
  assert.equal(findRateForDate(rates,'2026-01-05').usdToVes,50);
  assert.equal(findRateForDate(rates,'2025-12-31').usdToVes,0);
});

test('recalculateIncomeItems does not fabricate a rate of one when rate history is empty',()=>{
  const result=recalculateIncomeItems([item],'transaction_date',[],'2026-01-10','2026-01-10');
  assert.equal(result.items[0].appliedRate,0);
  assert.equal(result.totalGrossUsd,100);
  assert.equal(result.totalGrossVes,0);
  assert.equal(result.totalNetVes,0);
  assert.equal(result.appliedSummaryRate,0);
});

test('monthly count includes both months and clamps reversed range to one',()=>{
  assert.equal(computeMonthsCount('2026-01','2026-03'),3);
  assert.equal(computeMonthsCount('2026-03','2026-01'),1);
});
\ntest('money input accepts US and Venezuelan separators and normalizes display',()=>{\n  assert.equal(parseMoneyInput('12345.50'),12345.5);\n  assert.equal(parseMoneyInput('12.345,50'),12345.5);\n  assert.equal(parseMoneyInput('12,345.50'),12345.5);\n  assert.equal(parseMoneyInput('12345,50'),12345.5);\n  assert.equal(formatMoneyInput('12345.50'),'12.345,50');\n});\n\ntest('exchange-rate text preserves four decimal places',()=>{\n  assert.equal(parseMoneyInput('56.8421',4),56.8421);\n  assert.equal(parseMoneyInput('56,8421',4),56.8421);\n  assert.equal(formatMoneyInput('56.8421',4),'56,8421');\n});\n