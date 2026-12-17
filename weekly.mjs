const iso = date => date.split('/').reverse().join('-');
const cutoff = report => report.scope?.end ?? report.date;
const chronology = (a,b) => iso(cutoff(a)).localeCompare(iso(cutoff(b))) || iso(a.date).localeCompare(iso(b.date));
const series = report => JSON.stringify([report.scope?.cnpj,report.scope?.start]);
const reportKey = report => JSON.stringify([series(report),report.date,cutoff(report)]);
const emptyTotals = () => ({before:0, received:0, pending:0, added:0, increase:0, after:0});

export function compareReports(before, after) {
  if (chronology(before,after) >= 0) throw Error('Selecione dois relatórios diferentes em ordem de data de corte.');
  if (!before.scope || !after.scope || before.scope.cnpj !== after.scope.cnpj
      || before.scope.start !== after.scope.start || iso(before.scope.end) > iso(after.scope.end)) {
    throw Error('Compare relatórios da mesma empresa, com a mesma data inicial de vencimento e data final igual ou posterior.');
  }
  function titles(report) {
    const result = new Map();
    for (const client of report.clients) for (const t of client.titles) {
      const id = JSON.stringify([client.id,t.part,t.bill || [t.month,t.due]]);
      const existing=result.get(id);
      result.set(id,{client,value:(existing?.value ?? 0)+t.value});
    }
    return result;
  }
  const oldTitles=titles(before);
  const newTitles=titles(after);
  const byClient=new Map();
  for (const id of new Set([...oldTitles.keys(),...newTitles.keys()])) {
    const old=oldTitles.get(id);
    const next=newTitles.get(id);
    const client=(next ?? old).client;
    const row=byClient.get(client.id) ?? {id:client.id,name:client.name,...emptyTotals()};
    byClient.set(client.id,row);
    const a=old?.value ?? 0;
    const b=next?.value ?? 0;
    row.before+=a;
    row.after+=b;
    row.received+=Math.max(0,a-b);
    row.pending+=Math.min(a,b);
    row.added+=old ? 0 : b;
    row.increase+=old ? Math.max(0,b-a) : 0;
  }
  const rows=[...byClient.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  const totals=emptyTotals();
  for(const row of rows) for(const key of Object.keys(totals)) totals[key]+=row[key];
  return {totals,rows};
}

function historyOperation(write, report) {
  return new Promise((resolve,reject) => {
    const open=indexedDB.open('top-control-comparativo-semanal',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('relatorios');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('relatorios',write ? 'readwrite' : 'readonly');
      const store=tx.objectStore('relatorios');
      if(write) store.put({...report,savedAt:Date.now()},reportKey(report));
      const all=store.getAll();
      tx.oncomplete=()=>{db.close();resolve(all.result);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  });
}

export function receivedHistory(reports,filter) {
  const previous=new Map();
  const periods=[];
  for(const [index,report] of reports.entries()) {
    if(!report.scope) continue;
    const key=series(report);
    const earlier=previous.get(key);
    previous.set(key,{report,index});
    if(!earlier) continue;
    try {
      const {totals}=compareReports(filter(earlier.report),filter(report));
      periods.push({before:earlier.index,after:index,received:totals.received,pending:totals.after,previous:totals.before});
    } catch { /* Relatórios incompatíveis continuam selecionáveis no comparativo. */ }
  }
  return periods.reverse();
}

export function configureWeekly(currency,filter = report => report,renderCorrections) {
  const el=id=>document.getElementById('weekly'+(id ? '-'+id : ''));
  let reports=[];
  const metrics=[
    ['before','Pendente anterior'],
    ['received','Recebido por comparação'],
    ['pending','Ainda pendente do anterior'],
    ['added','Novos atrasos'],
    ['increase','Acréscimos no saldo'],
    ['after','Pendente atual'],
  ];

  function renderHistory() {
    const body=el('received-rows');
    body.replaceChildren();
    const periods=receivedHistory(reports,filter);
    el('received-history').hidden=!periods.length;
    for(const period of periods) {
      const row=body.insertRow();
      const button=document.createElement('button');
      button.type='button';
      button.className='plain';
      button.textContent=cutoff(reports[period.before])+' → '+cutoff(reports[period.after]);
      button.onclick=()=>{
        el('before').value=String(period.before);
        el('after').value=String(period.after);
        render();
        el('before').focus();
      };
      row.insertCell().append(button);
      row.insertCell().textContent=currency(period.received);
      row.insertCell().textContent=currency(period.pending);
    }
  }

  function render() {
    const summary=el('totals');
    const details=el('details');
    const body=el('clients');
    summary.replaceChildren();
    body.replaceChildren();
    details.hidden=true;
    const before=reports[el('before').value];
    const after=reports[el('after').value];
    if(!before || !after) {
      el('note').textContent='Primeiro relatório salvo neste navegador. Importe o próximo para comparar.';
      return;
    }
    try {
      const previous=filter(before);
      const {totals,rows}=compareReports(previous,filter(after));
      const previousClients=new Map(previous.clients.map(client=>[client.id,client]));
      el('note').textContent='Recebido por comparação soma os títulos que saíram da lista e as reduções de saldo.';
      for(const [key,label] of metrics) {
        if(key==='increase' && !totals.increase) continue;
        const card=document.createElement('div');
        card.className='weekly-metric';
        const title=document.createElement('span');
        title.textContent=label;
        const amount=document.createElement('strong');
        amount.textContent=currency(totals[key]);
        card.append(title,amount);
        summary.append(card);
      }
      for(const row of rows) {
        if(!row.received && !row.added && !row.increase) continue;
        const tr=document.createElement('tr');
        const name=document.createElement('td');
        name.textContent=row.name;
        const previousClient=previousClients.get(row.id);
        if(renderCorrections && row.received && previousClient) {
          const details=document.createElement('details');
          const summary=document.createElement('summary');
          summary.textContent='Corrigir título anterior';
          const entries=document.createElement('div');
          renderCorrections(previous,previousClient,entries);
          details.append(summary,entries);
          name.append(details);
        }
        tr.append(name);
        for(const value of [currency(row.before),currency(row.received),currency(row.pending),currency(row.added),currency(row.increase)]) {
          const td=document.createElement('td');
          td.textContent=value;
          tr.append(td);
        }
        body.append(tr);
      }
      details.hidden=!body.childElementCount;
    } catch(error) {
      el('note').textContent=error.message;
    }
  }

  function show(saved) {
    const unique=new Map();
    for(const report of saved.sort((a,b)=>(a.savedAt ?? 0)-(b.savedAt ?? 0))) {
      unique.set(reportKey(report),report);
    }
    reports=[...unique.values()].sort(chronology);
    if(!reports.length) return;
    el('').hidden=false;
    for(const id of ['before','after']) {
      const select=el(id);
      select.replaceChildren(new Option('Selecione',''));
      reports.forEach((report,i)=>select.add(new Option(report.scope ? 'Até '+cutoff(report)+' · emissão '+report.date : report.date,String(i))));
      select.disabled=reports.length<2;
    }
    const latest=reports.at(-1);
    el('after').value=String(reports.length-1);
    const previous=reports.findLastIndex(report=>chronology(report,latest)<0 && series(report)===series(latest));
    el('before').value=previous<0 ? '' : String(previous);
    render();
    renderHistory();
    if(previous<0 && reports.length>1) el('note').textContent='Selecione dois relatórios da mesma empresa e com a mesma data inicial de vencimento.';
  }

  el('before').onchange=render;
  el('after').onchange=render;
  return {
    savedReports: ()=>reports,
    reportHistory(active,groupFilter) {
      const available=reports.filter(report=>series(report)===series(active)&&chronology(report,active)<=0);
      return receivedHistory(available,report=>groupFilter(filter(report))).map(period=>({
        ...period, from:cutoff(available[period.before]), to:cutoff(available[period.after]),
        emissionFrom:available[period.before].date, emissionTo:available[period.after].date,
      }));
    },
    refresh() { render(); renderHistory(); },
    async restore() {
      try {
        const saved=await historyOperation(false);
        const latest=[...saved].sort((a,b)=>(b.savedAt ?? 0)-(a.savedAt ?? 0) || chronology(b,a))[0];
        show(saved);
        return latest;
      } catch { /* O importador continua disponível. */ }
    },
    async record(report) {show(await historyOperation(true,report));}
  };
}









