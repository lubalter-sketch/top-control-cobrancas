import { jsPDF } from 'jspdf';

export function createReportPdf({date, group, clients, isLoss, currency, metrics, groupFor}) {
  const doc=new jsPDF({unit:'mm',format:'a4'});
  const title=isLoss ? 'Relatório de perdas' : 'Relatório de cobranças';
  const titles=clients.reduce((count,c)=>count+(isLoss ? c.count : c.titles.length),0);
  const total=clients.reduce((sum,c)=>sum+(isLoss ? c.amount : c.total),0);
  doc.setProperties({title:title+' | Top Control'});
  function header(firstPage) {
    doc.setFillColor(24,22,19);
    doc.rect(13,13,184,30,'F');
    doc.setFillColor(211,174,112);
    doc.rect(13,41,184,2,'F');
    doc.setTextColor(230,197,139);
    doc.setFont('helvetica','bold');
    doc.setFontSize(10);
    doc.text('TOP CONTROL',18,23);
    doc.setTextColor(255,255,255);
    doc.setFontSize(17);
    doc.text(title,18,34);
    doc.setTextColor(35,32,27);
    doc.setFont('helvetica','normal');
    doc.setFontSize(10);
    doc.text('Grupo: '+group+(isLoss ? '' : '  |  Emissão do relatório: '+date),13,51);
    if(firstPage) doc.text(clients.length+(clients.length===1 ? ' cliente' : ' clientes')+'  |  '+titles+(titles===1 ? ' título' : ' títulos')+'  |  Total: '+currency(total),13,57);
    doc.setFillColor(247,238,220);
    doc.rect(13,62,184,8,'F');
    doc.setFont('helvetica','bold');
    doc.text('Código',16,67.4);
    doc.text('Cliente',34,67.4);
    doc.text('Títulos',153,67.4,{align:'right'});
    doc.text('Saldo em aberto',194,67.4,{align:'right'});
    doc.setFont('helvetica','normal');
    return 70;
  }
  let y=header(true);
  if(!clients.length) doc.text('Nenhum cliente neste grupo.',16,y+7);
  const sections=new Map();
  if (groupFor) {
    for (const client of clients) {
      const name=groupFor(client) || 'Sem grupo';
      if (!sections.has(name)) sections.set(name,[]);
      sections.get(name).push(client);
    }
  } else {
    sections.set('',clients);
  }

  function sectionHeader(name,subtotal,continuation=false) {
    doc.setFillColor(247,238,220);
    doc.rect(13,y,184,8,'F');
    doc.setFont('helvetica','bold');
    doc.text(name+(continuation ? ' (continuação)' : ''),16,y+5.4);
    doc.text('Subtotal: '+currency(subtotal),194,y+5.4,{align:'right'});
    doc.setFont('helvetica','normal');
    y+=8;
  }

  const orderedSections=[...sections].sort(([a],[b])=>a.localeCompare(b,'pt-BR'));
  for (const [name,members] of orderedSections) {
    const subtotal=members.reduce((sum,client)=>sum+client.total,0);
    for (const [i,client] of members.entries()) {
      const lines=doc.splitTextToSize(client.name,103);
      const height=Math.max(8,4.2*lines.length+4);
      const headingHeight=name && i===0 ? 8 : 0;
      if (y+headingHeight+height>276) {
        doc.addPage();
        y=header(false);
        if (name && i>0) sectionHeader(name,subtotal,true);
      }
      if (headingHeight) sectionHeader(name,subtotal);
      if (i%2===1) {
        doc.setFillColor(249,247,243);
        doc.rect(13,y,184,height,'F');
      }
      doc.text(String(client.id),16,y+5.4);
      doc.text(lines,34,y+5.4,{lineHeightFactor:1.19});
      doc.text(String(isLoss ? client.count : client.titles.length),153,y+5.4,{align:'right'});
      doc.text(currency(isLoss ? client.amount : client.total),194,y+5.4,{align:'right'});
      y+=height;
    }
  }
  if(metrics) {
    const percent=(part,whole)=>whole ? new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:2}).format(part/whole) : '—';
    function historyHeader() {
      doc.addPage();
      doc.setTextColor(35,32,27);
      doc.setFont('helvetica','bold');
      doc.setFontSize(16);
      doc.text('Histórico de recebidos e indicadores',13,23);
      doc.setFontSize(10);
      doc.setFont('helvetica','normal');
      doc.text('Grupo: '+group,13,30);
      doc.text('Índice de inadimplentes: '+percent(metrics.delinquent,metrics.base)
        +' ('+metrics.delinquent+' de '+metrics.base+' clientes da Aba 01 com atraso).',13,37);
      doc.text('Conversão: recebido por comparação ÷ saldo em atraso no início do período.',13,43);
      doc.setFillColor(247,238,220);
      doc.rect(13,49,184,8,'F');
      doc.setFont('helvetica','bold');
      doc.text('Datas de corte',15,54.5);
      doc.text('Saldo anterior',103,54.5,{align:'right'});
      doc.text('Recebido',136,54.5,{align:'right'});
      doc.text('Saldo final',170,54.5,{align:'right'});
      doc.text('Conversão',194,54.5,{align:'right'});
      doc.setFont('helvetica','normal');
      return 57;
    }
    let rowY=historyHeader();
    if(!metrics.periods.length) doc.text('Importe dois relatórios comparáveis para calcular a conversão.',15,rowY+7);
    metrics.periods.forEach((period,i)=>{
      const sameCut=period.from===period.to;
      const rowHeight=sameCut ? 14 : 9;
      if(rowY+rowHeight>276) rowY=historyHeader();
      if(i%2===1) {
        doc.setFillColor(249,247,243);
        doc.rect(13,rowY,184,rowHeight,'F');
      }
      doc.text(period.from+' a '+period.to,15,rowY+6);
      if(sameCut) {
        doc.setFontSize(8);
        doc.text('Emissões: '+period.emissionFrom+' a '+period.emissionTo,15,rowY+11);
        doc.setFontSize(10);
      }
      doc.text(currency(period.previous),103,rowY+6,{align:'right'});
      doc.text(currency(period.received),136,rowY+6,{align:'right'});
      doc.text(currency(period.pending),170,rowY+6,{align:'right'});
      doc.text(percent(period.received,period.previous),194,rowY+6,{align:'right'});
      rowY+=rowHeight;
    });
  }
  const pages=doc.getNumberOfPages();
  for(let page=1;page<=pages;page++) {
    doc.setPage(page);
    doc.setTextColor(100,90,72);
    doc.setFontSize(9);
    doc.text('Top Control',13,286);
    doc.text(page+' / '+pages,197,286,{align:'right'});
  }
  return doc;
}

