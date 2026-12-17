export function configurePublishedWeekly(el,currency) {
  const before=el('weekly-before');
  const after=el('weekly-after');
  const originalBefore=before.onchange;
  const originalAfter=after.onchange;
  const metrics=[
    ['previous','Pendente anterior'],
    ['received','Recebido por comparação'],
    ['remaining','Ainda pendente do anterior'],
    ['added','Novos atrasos'],
    ['pending','Pendente atual'],
  ];

  function show(periods) {
    const history=el('weekly-received-rows');
    history.replaceChildren();
    before.replaceChildren();
    after.replaceChildren();
    el('weekly-details').hidden=true;
    el('weekly').hidden=!periods.length;
    el('weekly-received-history').hidden=!periods.length;
    if (!periods.length) return;

    function selectPeriod(index) {
      before.value=after.value=String(index);
      const period=periods[index];
      const totals=el('weekly-totals');
      totals.replaceChildren();
      el('weekly-note').textContent='Recebido por comparação soma os títulos que saíram da lista e as reduções de saldo.';
      for (const [key,label] of metrics) {
        if (!Number.isFinite(period[key])) continue;
        const card=document.createElement('div');
        card.className='weekly-metric';
        const caption=document.createElement('span');
        caption.textContent=label;
        const amount=document.createElement('strong');
        amount.textContent=currency(period[key]);
        card.append(caption,amount);
        totals.append(card);
      }
    }

    periods.forEach((period,index)=>{
      before.add(new Option(period.from,String(index)));
      after.add(new Option(period.to,String(index)));
      const row=history.insertRow();
      const button=document.createElement('button');
      button.type='button';
      button.className='plain';
      button.textContent=period.from+' → '+period.to;
      button.onclick=()=>selectPeriod(index);
      row.insertCell().append(button);
      row.insertCell().textContent=currency(period.received);
      row.insertCell().textContent=currency(period.pending);
    });
    before.onchange=()=>selectPeriod(Number(before.value));
    after.onchange=()=>selectPeriod(Number(after.value));
    selectPeriod(0);
  }

  return {
    show,
    reset() {
      before.onchange=originalBefore;
      after.onchange=originalAfter;
    },
  };
}
