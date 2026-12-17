import Excel from 'exceljs';
import * as pdfjs from './vendor/pdf.min.mjs';
import {extractPdf,reconcile,currency} from './core.mjs';

import { configureWeekly } from './weekly.mjs';
import { configureCorrections } from './corrections.mjs';
import { configureLosses } from './losses.mjs';
import { createReportPdf } from './report-pdf.mjs';
import { configurePublishedWeekly } from './published-weekly.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;
const $ = id => document.getElementById(id);
const companyGroups = new Map([
  ...["1016","1017","1020","1022","1021","1018","1019","1111","1110","1112","1113"].map(id=>[id,'Minister']),
  ...['896','1057','897','892','980','902','900','983','893','930','901','1102'].map(id=>[id,'Raiomondi']),
  ...['580','583','949','805','951'].map(id=>[id,'Luther']),
]);
const billingGroup = client => companyGroups.get(String(client.id))
  ?? (client.group === 'Aba 01' ? 'Mensal' : client.group);
let base;
let result;
let billingBaseIds=new Set();
let activeReport;
let selected;
let published;
let financeCode='';
let googleAccess={enabled:false,authenticated:false};
try { financeCode=sessionStorage.getItem('top-control-finance-code') ?? ''; } catch { /* Disponível nesta aba. */ }

function syncFinanceField() {
  const canUpdate=Boolean(activeReport && !published || $('report').files.length);
  $('finance-code-label').hidden=googleAccess.enabled || !canUpdate || Boolean(financeCode);
  $('finance-google').hidden=!googleAccess.enabled || googleAccess.authenticated;
  $('report').required=!(activeReport && !published);
}
$('report').addEventListener('change',syncFinanceField);

function localBase(mode, bytes) {
  return new Promise((resolve,reject) => {
    const open = indexedDB.open('top-control-cobrancas',1);
    open.onupgradeneeded = () => open.result.createObjectStore('arquivos');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('arquivos',mode);
      const store = tx.objectStore('arquivos');
      const request = mode==='readonly' ? store.get('base') :
        bytes ? store.put(bytes,'base') : store.delete('base');
      tx.oncomplete = () => {db.close(); resolve(request.result);};
      tx.onerror = () => {db.close(); reject(tx.error);};
      tx.onabort = () => {db.close(); reject(tx.error);};
    };
  });
}

function syncBase() {
  $('base-note').textContent = base ? 'Base pronta. Escolha outro Excel só para substituir.' : 'Selecione na primeira importação.';
  $('base').required = !base;
  $('clear').hidden = !base;
}
function alertUser(text,error=false) {
  $('status').textContent=text;
  $('status').classList.toggle('error',error);
}
async function restoreBase() {
  try {base=await localBase('readonly');} catch { /* A base pode ser carregada em cada sessão. */ }
  syncBase();
}
const losses=configureLosses(currency,bytes=>extractPdf(pdfjs,bytes,{includeOpen:true}),async()=>{
  weekly.refresh();
  if(!activeReport || !base) return;
  await showReport(activeReport,base,{resetFilters:false});
});
const corrections=configureCorrections(currency,async()=>{
  weekly.refresh();
  if(activeReport && base) await showReport(activeReport,base,{resetFilters:false,clientId:selected?.id});
});
const filterReport=report=>corrections.exclude(losses.exclude(report));
const weekly=configureWeekly(currency,filterReport);
const viewKey='top-control-cobrancas-vista';
function saveView() {
  try {
    localStorage.setItem(viewKey,JSON.stringify({group:$('group').value,query:$('search').value,clientId:selected?.id ?? null}));
  } catch { /* A lista de cobrança continua disponível. */ }
}
function restoreView() {
  try { return JSON.parse(localStorage.getItem(viewKey)) ?? {}; }
  catch { return {}; }
}
const sourceKey='top-control-fonte-relatorio';
let savedLocalReport;
let preferPublished=false;
try { preferPublished=localStorage.getItem(sourceKey)==='publicado'; } catch { /* Opção disponível nesta aba. */ }

function updateSourceButton() {
  $('report-source').hidden=!(base && savedLocalReport);
  $('report-source').textContent=published ? 'Ver relatório deste navegador' : 'Ver relatório publicado';
}

async function openLocalReport() {
  const view=restoreView();
  const group=$('group');
  if ([...group.options].some(option=>option.value===view.group)) group.value=view.group;
  if (typeof view.query==='string') $('search').value=view.query;
  await showReport(savedLocalReport,base,{resetFilters:false,clientId:view.clientId});
  await weekly.restore();
  corrections.renderShortcut(weekly.savedReports());
}

const ready=Promise.all([restoreBase(),weekly.restore(),loadGoogleAccess()]).then(async([,report])=>{
  savedLocalReport=report;
  syncFinanceField();
  updateSourceButton();
  if (!base || !report || preferPublished) {
    await refreshPublished();
    if (published || !base || !report) return;
  }
  try { await openLocalReport(); }
  catch(error) { alertUser('Não foi possível reabrir o último relatório. '+error.message,true); }
});

$('report-source').onclick=async()=>{
  await ready;
  try {
    if (published) await openLocalReport();
    else await refreshPublished();
    preferPublished=Boolean(published);
    try { localStorage.setItem(sourceKey,preferPublished ? 'publicado' : 'local'); } catch { /* Opção disponível nesta aba. */ }
    updateSourceButton();
  } catch(error) {
    alertUser('Não foi possível mudar o relatório exibido. '+error.message,true);
  }
};

window.addEventListener('hashchange',()=>corrections.renderShortcut(weekly.savedReports()));

$('clear').onclick=async () => {
  try {
    await localBase('readwrite');
    base=null;
    savedLocalReport=null;
    updateSourceButton();
    result=null;
    activeReport=null;
    selected=null;
    $('clients').replaceChildren();
    $('results').hidden=true;
    $('report').value='';
    syncFinanceField();
    $('base').value='';
    try {localStorage.removeItem(viewKey);} catch { /* A base já foi removida. */ }
    syncBase();
    await refreshPublished();
    alertUser('Base removida deste navegador.');
  } catch {alertUser('Não foi possível apagar a base deste navegador.',true);}
};

$('import').onsubmit=async event => {
  event.preventDefault();
  await ready;
  const newFile=$('base').files[0];
  const reportFile=$('report').files[0];
  if ((!newFile && !base) || (!reportFile && (!activeReport || published))) return;
  const code=financeCode || $('finance-code').value.trim();
  if (googleAccess.enabled && !googleAccess.authenticated) {
    alertUser('Entre com Google para atualizar o relatório.',true);
    $('finance-google').focus();
    return;
  }
  if (!googleAccess.enabled && !code) {
    syncFinanceField();
    $('finance-code').focus();
    alertUser('Informe o código do Financeiro para atualizar o relatório no link público.',true);
    return;
  }
  $('run').disabled=true;
  $('clear').disabled=true;
  alertUser('Conferindo os títulos do relatório…');
  try {
    const baseBytes=newFile ? await newFile.arrayBuffer() : base;
    const report=reportFile ? await extractPdf(pdfjs,await reportFile.arrayBuffer()) : activeReport;
    await showReport(report,baseBytes);
    activeReport=report;
    saveView();
    if(newFile) {
      base=baseBytes;
      try {await localBase('readwrite',base);} catch {
        alertUser('A base ficará disponível apenas nesta aba do navegador.',true);
      }
      $('base').value='';
      syncBase();
    }
    if (reportFile) {
      await weekly.record(report);
      corrections.renderShortcut(weekly.savedReports());
      $('report').value='';
    }
    savedLocalReport=report;
    updateSourceButton();
    await publishReport(code);
    alertUser('Relatório atualizado no endereço principal.');
  } catch(error) {
    alertUser(error.message+(result ? ' O último resultado válido continua visível.' : ''),true);
  } finally {
    $('run').disabled=false;
    $('clear').disabled=false;
  }
};

async function showReport(report,baseBytes,{resetFilters=true,clientId=null}={}) {
    const nextWorkbook=new Excel.Workbook();
    await nextWorkbook.xlsx.load(baseBytes.slice(0));
    const baseIds=new Set();
    const clients=reconcile(nextWorkbook,filterReport(report),baseIds);
    if (published) {
      published=null;
      publicWeekly.reset();
      $('weekly').hidden=true;
      losses.render();
      $('email').hidden=false;
    }
    billingBaseIds=baseIds;
    result=clients;
    activeReport=report;
    selected=clients.find(client=>client.id===clientId) ?? null;
    $('summary').textContent=clients.length+' clientes · '+clients.reduce((sum,c)=>sum+c.titles.length,0)
      +' títulos vencidos · '+currency(clients.reduce((sum,c)=>sum+c.total,0));
    $('edition').textContent='Relatório de '+report.date;
    $('results').hidden=false;
    syncFinanceField();
    if(resetFilters) {
      $('search').value='';
      $('group').value='';
    }
    renderList();
}

const normalize=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
function selectedGroup() {
  const group=$('group').value;
  const viewingLosses=group==='Perdas';
  const source=viewingLosses ? published?.losses ?? losses.list(activeReport?.scope?.cnpj) : result;
  const clients=source.filter(client=>viewingLosses || !group || billingGroup(client)===group);
  return {group,viewingLosses,clients};
}
function renderList() {
  const search=normalize($('search').value);
  const {group,viewingLosses,clients:groupClients}=selectedGroup();
  const clients=groupClients.filter(client=>normalize(client.name+' '+client.id).includes(search));
  const total=groupClients.reduce((sum,client)=>sum+(viewingLosses ? client.amount : client.total),0);
  $('group-total').hidden=!group;
  $('group-total').textContent=group ? 'Total de '+group+': '+currency(total) : '';
  const list=$('clients');
  list.replaceChildren();
  for(const client of clients) {
    const item=document.createElement(viewingLosses ? 'div' : 'button');
    item.className='client';
    if(!viewingLosses) {
      item.type='button';
      item.setAttribute('aria-pressed',String(client===selected));
    }
    const label=document.createElement('strong');
    label.textContent=client.name;
    const detail=document.createElement('small');
    const category=viewingLosses ? 'Perdas' : billingGroup(client);
    const status=!viewingLosses && companyGroups.has(String(client.id)) && client.group!=='Aba 01' ? ' · '+client.group : '';
    detail.textContent=[client.id,category+status].filter(Boolean).join(' · ');
    const value=document.createElement('span');
    value.textContent=currency(viewingLosses ? client.amount : client.total);
    item.append(label,detail,value);
    if(!viewingLosses) item.onclick=()=>{selected=client; renderList(); saveView(); $('message').focus();};
    list.append(item);
  }
  if(!clients.length) list.textContent='Nenhum cliente neste filtro.';
  if(viewingLosses || !clients.includes(selected)) selected=null;
  $('placeholder').textContent=viewingLosses
    ? 'Valores cadastrados em Perdas.'
    : 'Selecione um cliente para abrir a cobrança.';
  $('charge').hidden=!selected;
  if (published) {
    $('correction-titles').replaceChildren(...(selected?.titles ?? []).map(title=>{
      const line=document.createElement('p');
      line.textContent=titleLine(title);
      return line;
    }));
  } else {
    corrections.renderClient(activeReport,selected);
  }
  $('placeholder').hidden=Boolean(selected);
  if(!selected) return;
  $('client-name').textContent=selected.name;
  $('contact').textContent=published ? '' : selected.email || 'E-mail não localizado na Aba 01.';
  $('message').value=selected.message;
  $('copied').textContent='';
}
function updateView() {
  renderList();
  saveView();
}
$('search').oninput=updateView;
$('group').onchange=updateView;
$('copy').onclick=async () => {
  try {await navigator.clipboard.writeText($('message').value); $('copied').textContent='Mensagem copiada.';}
  catch {$('message').select(); $('copied').textContent='Texto selecionado. Pressione Ctrl+C para copiar.';}
};
$('email').onclick=()=>{
  if(!selected) return;
  location.href='mailto:'+selected.email+'?subject='+encodeURIComponent('Top Control | Títulos em aberto')
    +'&body='+encodeURIComponent($('message').value);
};
$('download-pdf').onclick=()=>{
  if(!activeReport) return;
  try {
    const {group,viewingLosses,clients}=selectedGroup();
    const belongs=id=>!group || billingGroup({id,group:billingBaseIds.has(id) ? 'Aba 01' : ''})===group;
    const lossIds=new Set(losses.list(activeReport.scope?.cnpj).map(client=>client.id));
    const activeIds=new Set([...billingBaseIds].filter(id=>belongs(id)&&!lossIds.has(id)));
    const metrics=viewingLosses || published ? null : {
      base:activeIds.size,
      delinquent:clients.filter(client=>activeIds.has(client.id)).length,
      periods:weekly.reportHistory(activeReport,report=>({...report,clients:report.clients.filter(client=>belongs(client.id))})),
    };
    const pdf=createReportPdf({date:activeReport.date,group:group || 'Todos',clients,isLoss:viewingLosses,currency,metrics});
    const fileGroup=(group || 'todos').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
    pdf.save('Top_Control_'+fileGroup+'_'+activeReport.date.replaceAll('/','-')+'.pdf');
  } catch(error) {
    alertUser('Não foi possível gerar o PDF. '+error.message,true);
  }
};





async function publishReport(code) {
  const clients=result.map(client=>({
    id:client.id,name:client.name,group:billingGroup(client),total:client.total,
    titles:client.titles.map(({due,month,value})=>({due,month,value})),
  }));
  const periods=weekly.reportHistory(activeReport,report=>report);
  const sharedLosses=losses.list(activeReport.scope?.cnpj).map(({id,name,amount,count})=>({id,name,amount,count}));
  const response=await fetch('/api/consulta',{
    method:'POST',
    headers:{'Content-Type':'application/json',...(!googleAccess.enabled && {Authorization:'Bearer '+code})},
    body:JSON.stringify({date:activeReport.date,clients,periods,losses:sharedLosses}),
  });
  const payload=await response.json();
  if (!response.ok) {
    if (response.status===403 && googleAccess.enabled) {
      await loadGoogleAccess();
      syncFinanceField();
    }
    if (response.status===403 && !googleAccess.enabled) {
      financeCode='';
      try { sessionStorage.removeItem('top-control-finance-code'); } catch { /* Código em memória. */ }
      syncFinanceField();
    }
    throw Error(payload.error);
  }
  if (!googleAccess.enabled) {
    financeCode=code;
    $('finance-code').value='';
    try { sessionStorage.setItem('top-control-finance-code',code); } catch { /* Código em memória. */ }
  }
  syncFinanceField();
}

const publicWeekly=configurePublishedWeekly($,currency);

function titleLine(title) {
  return 'Vencimento '+title.due+' | competência '+title.month+' | '+currency(title.value);
}

async function refreshPublished() {
  try {
    const response=await fetch('/api/consulta',{cache:'no-store'});
    if (response.status===404 || !document.location.hostname.endsWith('.vercel.app') && !response.ok) return;
    const payload=await response.json();
    if (!response.ok) throw Error(payload.error);
    selected=null;
    published=payload.conteudo;
    result=published.clients.map(client=>({
      ...client,id:client.id ?? '',
      message:'Olá, equipe da '+client.name+'! Tudo bem?\n\nAqui é do financeiro da Top Control. Identificamos os seguintes títulos vencidos em aberto:\n\n'
        +client.titles.map(title=>'• '+titleLine(title)).join('\n')
        +'\n\nTotal em aberto: '+currency(client.total)+'.\n\nSe o pagamento já foi realizado, por favor nos encaminhe o comprovante para conferência.',
    }));
    published.losses=published.losses.map(loss=>({...loss,id:loss.id ?? '',count:loss.count ?? 0}));
    activeReport={date:published.date};
    $('edition').textContent='Relatório de '+published.date;
    $('summary').textContent=result.length+' clientes · '+result.reduce((sum,c)=>sum+c.titles.length,0)
      +' títulos vencidos · '+currency(result.reduce((sum,c)=>sum+c.total,0));
    $('results').hidden=false;
    $('email').hidden=true;
    losses.render(published.losses);
    $('correction-shortcut').hidden=true;
    publicWeekly.show(published.periods);
    syncFinanceField();
    updateSourceButton();
    renderList();
  } catch (error) {
    alertUser('Não foi possível carregar o relatório publicado. '+error.message,true);
  }
}

async function loadGoogleAccess() {
  try {
    const response=await fetch('/api/financeiro',{cache:'no-store'});
    if (response.ok) googleAccess=await response.json();
  } catch { /* A consulta dos relatórios continua disponível. */ }
  const url=new URL(location.href);
  const access=url.searchParams.get('acesso');
  if (!access) return;
  url.searchParams.delete('acesso');
  history.replaceState(null,'',url);
  if (access==='negado') alertUser('Esta conta Google pode consultar, mas não pode atualizar o relatório.',true);
  else if (access==='erro') alertUser('Não foi possível confirmar o acesso com Google.',true);
  else if (googleAccess.authenticated) alertUser('Acesso confirmado. Você pode atualizar as cobranças.');
}
