import React from 'react';
import { CatalogEntry, CatalogField, calculateCatalogSummary } from '../data/certificationCatalog';

type Props={entry:CatalogEntry; data:Record<string,unknown>; disabled:boolean; onChange:(data:Record<string,unknown>)=>void; onPrepare:()=>void};
const money=(n:number)=>new Intl.NumberFormat('es-VE',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n);
function FieldControl({field,value,disabled,onChange}:{field:CatalogField;value:unknown;disabled:boolean;onChange:(v:unknown)=>void}){
 const cls='ui-input w-full px-3 py-2 text-xs disabled:opacity-60';
 if(field.kind==='table'){
  const rows=Array.isArray(value)?value as Record<string,unknown>[]:[];
  const cols=field.columns||[];
  return <div className="space-y-2"><div className="overflow-x-auto border border-[var(--border-hairline)] rounded-md"><table className="w-full text-xs"><thead><tr>{cols.map(c=><th key={c.key} className="p-2 text-left bg-[var(--surface-subtle)]">{c.label}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i} className="border-t border-[var(--border-hairline)]">{cols.map(col=><td key={col.key} className="p-1.5 min-w-[110px]"><input disabled={disabled} type={col.kind==='date'?'date':col.kind==='currency'||col.kind==='number'?'number':'text'} step={col.kind==='currency'?'0.01':'any'} value={String(row[col.key]??'')} className={cls} onChange={e=>onChange(rows.map((r,j)=>j===i?{...r,[col.key]:e.target.value}:r))}/></td>)}</tr>)}</tbody></table></div>{!disabled&&<button type="button" className="ui-btn-secondary px-3 py-1.5 text-xs" onClick={()=>onChange([...rows,Object.fromEntries(cols.map(c=>[c.key,'']))])}>+ Agregar fila</button>}</div>;
 }
 if(field.kind==='select')return <select disabled={disabled} className={cls} value={String(value??'')} onChange={e=>onChange(e.target.value)}><option value="">Seleccione…</option>{(field.options||[]).map(o=><option key={o}>{o}</option>)}</select>;
 if(field.kind==='textarea')return <textarea disabled={disabled} className={cls} rows={3} value={String(value??'')} onChange={e=>onChange(e.target.value)}/>;
 if(field.kind==='boolean')return <input disabled={disabled} type="checkbox" checked={Boolean(value)} onChange={e=>onChange(e.target.checked)}/>;
 return <input disabled={disabled} className={cls} type={field.kind==='date'?'date':field.kind==='number'||field.kind==='currency'?'number':'text'} step={field.kind==='currency'?'0.01':'any'} value={String(value??'')} onChange={e=>onChange(e.target.value)}/>;
}
export function CatalogCertificationForm({entry,data,disabled,onChange,onPrepare}:Props){
 const set=(key:string,value:unknown)=>onChange({...data,[key]:value});
 const summary=calculateCatalogSummary(entry,data); const currency=String(data.currencyCode||'USD'); const rate=Number(data.exchangeRate)||0; const rateDate=String(data.exchangeRateDate||''); const rateSource=String(data.exchangeRateSource||'Referencial'); const fxValid=rate>0&&!!rateDate;
