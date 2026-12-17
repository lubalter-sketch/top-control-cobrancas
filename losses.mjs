const storageKey='top-control-perdas-v1';
const clientKey=(cnpj,id)=>cnpj+':'+id;

export function lossEntries(report) {
  const cnpj=report.scope?.cnpj;
  if(!cnpj || report.clients.length!==1) {
    throw Error('Use um PDF individual de contas a receber para cada cliente.');
  }
  const [client]=report.clients;
  return [{cnpj,id:client.id,name:client.name,date:report.date,count:client.titles.length,
    amount:client.titles.reduce((sum,title)=>sum+title.value,0)}];
}

export function configureLosses(currency,readPdf,onChange) {
  const el=id=>document.getElementById('losses-'+id);
  let entries=new Map();
  try {
    entries=new Map(JSON.parse(localStorage.getItem(storageKey) ?? '[]'));
  } catch { /* Novos cadastros continuam disponíveis. */ }

  function render(publishedEntries) {
    const readOnly=Boolean(publishedEntries);
    const data=[...(publishedEntries ?? entries.values())].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
    el('form').hidden=readOnly;
    el('instructions').hidden=readOnly;
    el('count').textContent=data.length ? data.length+' clientes · '+currency(data.reduce((s,c)=>s+c.amount,0)) : 'Cadastro separado';
    const list=el('list');
    list.replaceChildren();
    if(!data.length) return;
    const table=document.createElement('table');
    const head=table.createTHead().insertRow();
    const labels=readOnly ? ['Cliente','Títulos','Saldo cadastrado'] : ['Cliente','Títulos','Saldo cadastrado','Emissão',''];
    for(const label of labels) {
      const th=document.createElement('th');
      th.textContent=label;
      th.scope='col';
      head.append(th);
    }
    const body=table.createTBody();
    for(const item of data) {
      const row=body.insertRow();
      const name=item.id ? item.name+' (#'+item.id+')' : item.name;
      const values=[name,item.count || '—',currency(item.amount)];
      if (!readOnly) values.push(item.date);
      for(const value of values) row.insertCell().textContent=value;
      if (readOnly) continue;
      const button=document.createElement('button');
      button.type='button';
      button.className='plain';
      button.textContent='Retirar de Perdas';
      button.setAttribute('aria-label','Retirar de Perdas: '+item.name);
      button.onclick=async()=>{
        const updated=new Map(entries);
        updated.delete(clientKey(item.cnpj,item.id));
        await save(updated,'Cliente retirado de Perdas.');
      };
      row.insertCell().append(button);
    }
    list.append(table);
  }

  async function save(next,message) {
    const status=el('status');
    try {
      localStorage.setItem(storageKey,JSON.stringify([...next]));
      entries=next;
      render();
      status.textContent=message;
    } catch {
      status.textContent='Não foi possível guardar esses dados no navegador.';
      return;
    }
    try { await onChange(); } catch {
      status.textContent=message+' Importe novamente o PDF semanal para atualizar a lista.';
    }
  }

  el('form').onsubmit=async event=>{
    event.preventDefault();
    const files=[...el('files').files];
    el('save').disabled=true;
    el('status').textContent='Lendo os PDFs individuais…';
    const parsed=[];
    const errors=[];
    try {
      for(const file of files) {
        try {parsed.push(...lossEntries(await readPdf(await file.arrayBuffer())));}
        catch(error) {errors.push(file.name+': '+error.message);}
      }
      if(!parsed.length) {
        el('status').textContent=errors.join(' ');
        return;
      }
      const next=new Map(entries);
      for(const item of parsed) next.set(clientKey(item.cnpj,item.id),item);
      await save(next,parsed.length+' PDF(s) cadastrado(s). '+errors.join(' '));
      el('files').value='';
    } finally {
      el('save').disabled=false;
    }
  };

  render();
  return {
    render,
    list(cnpj) {
      return [...entries.values()].filter(item=>!cnpj || item.cnpj===cnpj)
        .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
    },
    exclude(report) {
      return {...report,clients:report.clients.filter(client=>!entries.has(clientKey(report.scope?.cnpj,client.id)))};
    }
  };
}

