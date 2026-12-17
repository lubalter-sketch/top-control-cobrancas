const storageKey='top-control-titulos-com-erro-v1';
const identity=(report,id,title)=>JSON.stringify([
  report.scope?.cnpj ?? '',String(id),title.bill ?? '',title.part,title.month,title.due
]);

export function excludedReport(report,excluded) {
  const clients=report.clients.map(client=>({...client,
    titles:client.titles.filter(title=>!excluded.has(identity(report,client.id,title)))
  })).filter(client=>client.titles.length);
  return {...report,clients};
}

export function findCorrection(reports,match) {
  const candidates=new Map();
  for(const report of reports) for(const client of report.clients) {
    if(String(client.id)!==match.id) continue;
    for(const title of client.titles) {
      if(title.due!==match.due || title.month!==match.month || title.value!==match.value) continue;
      candidates.set(identity(report,client.id,title),{report,client,title});
    }
  }
  return candidates.size===1 ? candidates.values().next().value : null;
}

export function configureCorrections(currency,onChange) {
  const history=document.getElementById('correction-history');
  const container=document.getElementById('corrections');
  const status=document.getElementById('correction-status');
  const titles=document.getElementById('correction-titles');
  let excluded=new Map();
  try { excluded=new Map(JSON.parse(localStorage.getItem(storageKey) ?? '[]')); }
  catch { /* O painel continua disponível nesta sessão. */ }

  function row(parent,text,label,action) {
    const line=document.createElement('p');
    const name=document.createElement('span');
    name.textContent=text+' ';
    const button=document.createElement('button');
    button.type='button';
    button.className='plain';
    button.textContent=label;
    button.addEventListener('click',action);
    line.append(name,button);
    parent.append(line);
  }

  function renderHistory() {
    container.hidden=!excluded.size;
    history.replaceChildren();
    for(const [key,entry] of excluded) {
      row(history,entry.name+' · '+entry.description.replace(/^Boleto [^·]+ · /,''),'Restaurar',async()=>{
        const next=new Map(excluded);
        next.delete(key);
        await save(next,'Título restaurado.');
      });
    }
  }

  async function save(next,message) {
    try { localStorage.setItem(storageKey,JSON.stringify([...next])); }
    catch {
      status.textContent='O navegador não conseguiu salvar a alteração.';
      return;
    }
    excluded=next;
    renderHistory();
    try {
      await onChange();
      status.textContent=message;
    } catch {
      status.textContent=message+' Atualize a página para recalcular os saldos.';
    }
  }

  renderHistory();
  return {
    exclude: report=>excludedReport(report,excluded),
    renderShortcut(reports) {
      const target=document.getElementById('correction-shortcut');
      const params=new URLSearchParams(location.hash.slice(1));
      const id=params.get('corrigir');
      target.hidden=!id;
      target.replaceChildren();
      if(!id) return;
      const match={id,due:params.get('vencimento'),month:params.get('competencia'),value:Number(params.get('centavos'))};
      const candidate=findCorrection(reports,match);
      const label=document.createElement('h2');
      label.textContent='Corrigir título do histórico';
      target.append(label);
      if(!candidate) {
        const status=document.createElement('p');
        status.textContent='Importe o primeiro PDF, que contém o título, para abrir a correção.';
        target.append(status);
        return;
      }
      const {report,client,title}=candidate;
      const key=identity(report,client.id,title);
      const description='Competência '+title.month+' · '+title.due+' · '+currency(title.value);
      const summary=client.name+' · '+description;
      if(excluded.has(key)) {
        const done=document.createElement('p');
        done.textContent=summary+' — excluído por erro.';
        target.append(done);
        return;
      }
      row(target,summary,'Excluir por erro',async()=>{
        const next=new Map(excluded);
        next.set(key,{name:client.name,description});
        await save(next,'Título excluído da cobrança e do comparativo.');
        this.renderShortcut(reports);
      });
    },
    renderClient(report,client,target=titles) {
      target.replaceChildren();
      if(!report || !client) return;
      const groups=new Map();
      for(const title of client.titles) {
        const key=identity(report,client.id,title);
        const existing=groups.get(key);
        if(existing) existing.value+=title.value;
        else groups.set(key,{...title});
      }
      for(const [key,title] of groups) {
        const reference='Competência '+title.month;
        const description=reference+' · '+title.due+' · '+currency(title.value);
        row(target,description,'Excluir por erro',async()=>{
          const next=new Map(excluded);
          next.set(key,{name:client.name,description});
          await save(next,'Título excluído da cobrança e do comparativo.');
        });
      }
    }
  };
}



