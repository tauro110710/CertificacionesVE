import { zipSync, strToU8 } from 'fflate';
import { Certification, Client, FirmSettings } from '../types';

const xml=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const paragraph=(text:string,bold=false)=>`<w:p><w:pPr><w:spacing w:after="160" w:line="300" w:lineRule="auto"/></w:pPr><w:r>${bold?'<w:rPr><w:b/></w:rPr>':''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;
export function generateCertificationDocx(cert:Certification,client:Client,settings:FirmSettings):void{
 const title=cert.title||'Certificación profesional';
 const body=[settings.firmName,settings.accountantName+' · CPC '+settings.cpcNumber+' · RIF '+settings.firmRif,settings.address+' · '+settings.phone,'',title,'Folio: '+(cert.certificateNumber||cert.draftCode),'Cliente: '+client.name+' · Identificación: '+client.taxId,'Actividad: '+client.activity,'Destinatario: '+(cert.recipient||'A quien pueda interesar'),'Período: '+cert.periodStart+' al '+cert.periodEnd,'Normativa / referencia: '+cert.normativeRef,'' ,...cert.draftBodyText.split(/\\n+/),'',cert.closingClause,'',cert.observations?'Observaciones: '+cert.observations:'','',settings.city+' · '+cert.issuanceDate,'','Firma del Contador Público: __________________________','CPC: '+settings.cpcNumber,'Sello profesional:'].filter(x=>x!==undefined);
 const paragraphs=body.map((p,i)=>paragraph(p,i===0||i===4)).join('');
 const documentXml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
 const files:Record<string,Uint8Array>={
 '[Content_Types].xml':strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
 '_rels/.rels':strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
 'word/document.xml':strToU8(documentXml),
 };
 const blob=new Blob([zipSync(files)],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
 const url=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=url;anchor.download=(cert.certificateNumber||cert.draftCode||'certificacion')+'.docx';document.body.appendChild(anchor);anchor.click();anchor.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
