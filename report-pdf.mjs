import { jsPDF } from 'jspdf';

export function createReportPdf({date, group, clients, isLoss, currency}) {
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
  clients.forEach((client,i)=>{
    const lines=doc.splitTextToSize(client.name,103);
    const height=Math.max(8,4.2*lines.length+4);
    if(y+height>276) {
      doc.addPage();
      y=header(false);
    }
    if(i%2===1) {
      doc.setFillColor(249,247,243);
      doc.rect(13,y,184,height,'F');
    }
    doc.text(String(client.id),16,y+5.4);
    doc.text(lines,34,y+5.4,{lineHeightFactor:1.19});
    doc.text(String(isLoss ? client.count : client.titles.length),153,y+5.4,{align:'right'});
    doc.text(currency(isLoss ? client.amount : client.total),194,y+5.4,{align:'right'});
    y+=height;
  });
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
