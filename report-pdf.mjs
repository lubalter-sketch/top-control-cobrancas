import { jsPDF } from 'jspdf';

export function createReportPdf(report) {
  let scale=1;
  let doc=renderReport(report,scale);
  while (doc.getNumberOfPages()>3) {
    scale*=0.86;
    doc=renderReport(report,scale);
  }
  return doc;
}

function renderReport({date, group, clients, isLoss, currency, metrics, groupFor, lastGroups=[]},scale) {
  const doc=new jsPDF({unit:'mm',format:'a4'});
  const title=isLoss ? 'Relatório de perdas' : 'Relatório de cobranças';
  const titles=clients.reduce((count,c)=>count+(isLoss ? c.count : c.titles.length),0);
  const total=clients.reduce((sum,c)=>sum+(isLoss ? c.amount : c.total),0);
  doc.setProperties({title:title+' | Top Control'});
  const bottom=280;
  const bodySize=9*scale;
  const bandHeight=6*scale;
  const rowBaseline=3.45*scale;
  const lineStep=3.65*scale;
  function header(firstPage) {
    doc.setFillColor(24,22,19);
    doc.rect(13,13,184,18,'F');
    doc.setFillColor(211,174,112);
    doc.rect(13,30,184,1,'F');
    doc.setTextColor(230,197,139);
    doc.setFont('helvetica','bold');
    doc.setFontSize(10);
    doc.text('TOP CONTROL',18,20);
    doc.setTextColor(255,255,255);
    doc.setFontSize(14);
    doc.text(title,18,27);
    doc.setTextColor(35,32,27);
    doc.setFont('helvetica','normal');
    doc.setFontSize(9);
    doc.text('Grupo: '+group+(isLoss ? '' : '  |  Emissão do relatório: '+date),13,37);
    if(firstPage) doc.text(clients.length+(clients.length===1 ? ' cliente' : ' clientes')+'  |  '+titles+(titles===1 ? ' título' : ' títulos')+'  |  Total: '+currency(total),13,42);
    doc.setFillColor(247,238,220);
    doc.rect(13,46,184,6,'F');
    doc.setFont('helvetica','bold');
    doc.text('Código',16,50.2);
    doc.text('Cliente',34,50.2);
    doc.text('Títulos',153,50.2,{align:'right'});
    doc.text('Saldo em aberto',194,50.2,{align:'right'});
    doc.setFont('helvetica','normal');
    doc.setFontSize(bodySize);
    return 52;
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
    doc.rect(13,y,184,bandHeight,'F');
    doc.setFont('helvetica','bold');
    doc.text(name+(continuation ? ' (continuação)' : ''),16,y+rowBaseline);
    doc.text('Subtotal: '+currency(subtotal),194,y+rowBaseline,{align:'right'});
    doc.setFont('helvetica','normal');
    y+=bandHeight;
  }

  const firstGroups=['Mensal','Pendências antigas'];
  const rank=name=>{
    const index=firstGroups.indexOf(name);
    return index>=0 ? index : lastGroups.includes(name) ? 3 : 2;
  };
  const orderedSections=[...sections].sort(([a],[b])=>rank(a)-rank(b) || a.localeCompare(b,'pt-BR'));
  for (const [name,members] of orderedSections) {
    const subtotal=members.reduce((sum,client)=>sum+client.total,0);
    for (const [i,client] of members.entries()) {
      const lines=doc.splitTextToSize(client.name,103);
      const height=lineStep*lines.length+1.3*scale;
      const headingHeight=name && i===0 ? bandHeight : 0;
      if (y+headingHeight+height>bottom) {
        doc.addPage();
        y=header(false);
        if (name && i>0) sectionHeader(name,subtotal,true);
      }
      if (headingHeight) sectionHeader(name,subtotal);
      if (i%2===1) {
        doc.setFillColor(249,247,243);
        doc.rect(13,y,184,height,'F');
      }
      doc.text(String(client.id),16,y+rowBaseline);
      doc.text(lines,34,y+rowBaseline,{lineHeightFactor:1.15});
      doc.text(String(isLoss ? client.count : client.titles.length),153,y+rowBaseline,{align:'right'});
      doc.text(currency(isLoss ? client.amount : client.total),194,y+rowBaseline,{align:'right'});
      y+=height;
    }
  }
  if(metrics) {
    const percent=(part,whole)=>whole ? new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:2}).format(part/whole) : '—';
    const columns=[['Datas de corte',15],['Saldo anterior',103],['Recebido',136],['Saldo final',170],['Conversão',194]];
    function historyHeader(top) {
      doc.setTextColor(35,32,27);
      doc.setFont('helvetica','bold');
      doc.setFontSize(12);
      doc.text('Histórico de recebidos e indicadores',13,top+5);
      doc.setFontSize(8.5);
      doc.setFont('helvetica','normal');
      doc.text('Grupo: '+group+'  |  Índice de inadimplentes: '+percent(metrics.delinquent,metrics.base)
        +' ('+metrics.delinquent+' de '+metrics.base+' clientes da Aba 01 com atraso).',13,top+10);
      doc.text('Conversão: recebido por comparação ÷ saldo em atraso no início do período.',13,top+14.5);
      doc.setFillColor(247,238,220);
      doc.rect(13,top+17,184,6,'F');
      doc.setFont('helvetica','bold');
      for (const [label,x] of columns) doc.text(label,x,top+21,{align:x===15?'left':'right'});
      doc.setFont('helvetica','normal');
      doc.setFontSize(bodySize);
      return top+23;
    }
    const historyRowHeight=period=>(period?.from===period?.to ? 8.6 : 5.2)*scale;
    let historyTop=y+5;
    if (historyTop+23+historyRowHeight(metrics.periods[0])>bottom) {
      doc.addPage();
      historyTop=13;
    }
    let rowY=historyHeader(historyTop);
    if (!metrics.periods.length) doc.text('Importe dois relatórios comparáveis para calcular a conversão.',15,rowY+4);
    metrics.periods.forEach((period,i)=>{
      const sameCut=period.from===period.to;
      const rowHeight=historyRowHeight(period);
      if (rowY+rowHeight>bottom) {
        doc.addPage();
        rowY=historyHeader(13);
      }
      if (i%2===1) {
        doc.setFillColor(249,247,243);
        doc.rect(13,rowY,184,rowHeight,'F');
      }
      doc.text(period.from+' a '+period.to,15,rowY+rowBaseline);
      if (sameCut) {
        doc.setFontSize(7.5*scale);
        doc.text('Emissões: '+period.emissionFrom+' a '+period.emissionTo,15,rowY+7*scale);
        doc.setFontSize(bodySize);
      }
      doc.text(currency(period.previous),103,rowY+rowBaseline,{align:'right'});
      doc.text(currency(period.received),136,rowY+rowBaseline,{align:'right'});
      doc.text(currency(period.pending),170,rowY+rowBaseline,{align:'right'});
      doc.text(percent(period.received,period.previous),194,rowY+rowBaseline,{align:'right'});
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

