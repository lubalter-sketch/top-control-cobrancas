const iso = date => date.split('/').reverse().join('-');
const emptyTotals = () => ({before:0, received:0, pending:0, added:0, increase:0, after:0});

export function compareReports(before, after) {
  if (iso(before.date) >= iso(after.date)) throw Error('Selecione duas datas diferentes em ordem cronológica.');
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
      if(write) store.put(report,JSON.stringify([report.date,report.scope?.cnpj,report.scope?.start]));
      const all=store.getAll();
      tx.oncomplete=()=>{db.close();resolve(all.result);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  });
}

export function configureWeekly(currency) {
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
      const {totals,rows}=compareReports(before,after);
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
        for(const value of [row.name,currency(row.before),currency(row.received),currency(row.pending),currency(row.added),currency(row.increase)]) {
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
    reports=saved.sort((a,b)=>iso(a.date).localeCompare(iso(b.date)));
    if(!reports.length) return;
    el('').hidden=false;
    for(const id of ['before','after']) {
      const select=el(id);
      select.replaceChildren(new Option('Selecione',''));
      reports.forEach((report,i)=>select.add(new Option(report.date+(report.scope ? ' · desde '+report.scope.start : ''),String(i))));
      select.disabled=reports.length<2;
    }
    const latest=reports.at(-1);
    el('after').value=String(reports.length-1);
    const previous=reports.findLastIndex(report=>iso(report.date)<iso(latest.date) && report.scope?.cnpj===latest.scope?.cnpj && report.scope?.start===latest.scope?.start);
    el('before').value=previous<0 ? '' : String(previous);
    render();
    if(previous<0 && reports.length>1) el('note').textContent='Selecione dois relatórios da mesma empresa e com a mesma data inicial de vencimento.';
  }

  el('before').onchange=render;
  el('after').onchange=render;
  return {
    async restore() { try {show(await historyOperation(false));} catch { /* O importador continua disponível. */ } },
    async record(report) {show(await historyOperation(true,report));}
  };
}
