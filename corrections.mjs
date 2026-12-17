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


