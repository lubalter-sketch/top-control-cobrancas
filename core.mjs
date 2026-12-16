const amountPattern = /-?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}/g;
const groupPattern = /^1?\s*Cliente:\s*(\d+)\s+Nome:\s*(.+)$/i;
const titlePattern = /^1?\s*(\d{2}\/\d{4})\s+(?:(\S+)\s+)?(\d+\/\d+)\s+(\d{2}\/\d{2}\/\d{4})\s+(.+)$/;
const normalize = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const key = value => normalize(value).replace(/[^a-z0-9]/g,'');
const code = value => /^\d+(?:\.0+)?$/.test(String(value).trim()) ? String(Number(value)) : '';
const cents = value => Number(value.replace(/[.,]/g,''));
const isoDate = value => value.split('/').reverse().join('-');
export const currency = cents => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);

export async function extractPdf(pdfjs, bytes, options) {
  const pdf = await pdfjs.getDocument({data:new Uint8Array(bytes), isEvalSupported:false}).promise;
  try {
    const lines = [];
    for (let i=1; i<=pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const {items} = await page.getTextContent();
      const rows = new Map();
      for (const item of items) {
        if (!item.str?.trim()) continue;
        const y = Math.round(item.transform[5]);
        const near = [y,y-1,y+1].find(value => rows.has(value)) ?? y;
        if (!rows.has(near)) rows.set(near,[]);
        rows.get(near).push(item);
      }
      lines.push(...Array.from(rows).sort((a,b) => b[0]-a[0]).map(([,items]) =>
        items.sort((a,b) => a.transform[4]-b.transform[4]).map(item => item.str.trim()).join(' ')
      ));
    }
    return parseLines(lines,options);
  } finally {
    await pdf.destroy();
  }
}

export function parseLines(lines,{includeOpen=false}={}) {
  const text = lines.join('\n');
  const date = text.match(/Emissão:\s*(\d{2}\/\d{2}\/\d{4})/)?.[1];
  const range = text.match(/Vencimento:\s*(\d{2}\/\d{2}\/\d{4})\s+at[eé]\s+(\d{2}\/\d{2}\/\d{4})/i);
  const cnpj = text.match(/C\.?\s*N\.?\s*P\.?\s*J\.?:\s*([\d./-]+)/i)?.[1]?.replace(/\D/g,'');
  const totalIndex = lines.findLastIndex(line => /Total geral:/i.test(line));
  if (!date || totalIndex < 0 || !text.includes('RELAÇÃO DE CONTAS A RECEBER')) {
    throw Error('Selecione a Relação de Contas a Receber da Top Control em PDF com texto selecionável.');
  }
  const totalLine = lines[totalIndex].split(/Total geral:/i)[1];
  const expected = (totalLine.match(amountPattern) ?? lines[totalIndex+1]?.match(amountPattern))?.at(-1);
  const clients = new Map();
  const seen = new Set();
  let client;
  let actual = 0;
  let blockTotal = 0;
  for (let index=0; index<lines.length; index++) {
    let line = lines[index];
    if (/^1?\s*Cliente:\s*$/i.test(line) && /^1?\s*\d+\s+Nome:/i.test(lines[index+1] ?? '')) {
      const continuation = lines[++index].replace(/^1\s+(?=\d)/,'');
      line += ' '+continuation;
    }
    if (/^Cliente:\s*\d+\s*$/i.test(line)) continue;
    const group = line.match(groupPattern);
    if (/^1?\s*Cliente:/i.test(line) && !group) throw Error('Não foi possível identificar um cliente no PDF.');
    if (group) {
      if (client) throw Error('O subtotal de um cliente está ausente no PDF.');
      blockTotal = 0;
      const id = code(group[1]);
      if (!clients.has(id)) clients.set(id,{id,name:group[2],titles:[]});
      client = clients.get(id);
    }
    const subtotal = line.match(/Total do cliente:\s*(.*)$/i);
    if (subtotal) {
      const expectedClient = (subtotal[1].match(amountPattern) ?? lines[index+1]?.match(amountPattern))?.at(-1);
      if (!client || !expectedClient || blockTotal !== cents(expectedClient)) {
        throw Error('O subtotal de um cliente não bate com os títulos lidos no PDF.');
      }
      client = null;
      continue;
    }
    const title = line.match(titlePattern);
    if (!title) continue;
    const amounts = title[5].match(amountPattern);
    if (!client || amounts?.length !== 11) throw Error('Há um título do PDF que não pôde ser conferido.');
    const fingerprint = [client.id,...title.slice(1)].join('|');
    if (seen.has(fingerprint)) throw Error('O relatório contém títulos com linhas idênticas. Confira o PDF.');
    seen.add(fingerprint);
    const value = cents(amounts.at(-1));
    actual += value;
    blockTotal += value;
    if (value > 0 && (includeOpen || isoDate(title[4]) < isoDate(date))) {
      client.titles.push({month:title[1],bill:title[2],part:title[3],due:title[4],value});
    }
  }
  if (client || !expected || (!seen.size && actual !== 0) || actual !== cents(expected)) throw Error('Os registros lidos não batem com o total em aberto do PDF.');
  return {date,scope:range && cnpj ? {cnpj,start:range[1],end:range[2]} : null,clients:[...clients.values()].filter(client => client.titles.length)};
}

const fields = ['Status da cobrança','Títulos em aberto','Saldo em aberto','Relatório de cobrança'];
export function reconcile(workbook, report) {
  const sheet = workbook.worksheets[0];
  if (!sheet) throw Error('A planilha não tem abas.');
  let header, columns;
  for (let i=1; i<=Math.min(35,sheet.rowCount); i++) {
    const map = new Map();
    sheet.getRow(i).eachCell((cell,col) => map.set(key(cell.value == null ? '' : cell.text),col));
    if (map.has('codcliente') && map.has('cliente')) {header=i; columns=map; break;}
  }
  if (!columns) throw Error('Na Aba 01, não encontrei as colunas Cód. Cliente e Cliente.');
  const rows = new Map();
  let lastValueColumn = 0;
  sheet.eachRow((row,index) => {
    row.eachCell((cell,col) => { if (cell.value !== null) lastValueColumn = Math.max(lastValueColumn,col); });
    if (index <= header) return;
    const id = code(row.getCell(columns.get('codcliente')).text);
    if (!id || !row.getCell(columns.get('cliente')).text) return;
    if (!rows.has(id)) rows.set(id,[]);
    rows.get(id).push(row);
  });
  const existing = fields.map(field => columns.get(key(field)));
  if (existing.some(Boolean) && !existing.every(Boolean)) throw Error('As colunas de cobrança da Aba 01 estão incompletas.');
  const statusColumns = existing.every(Boolean) ? existing : fields.map((_,i) => Math.max(21,lastValueColumn)+1+i);
  fields.forEach((field,i) => {
    const c = sheet.getRow(header).getCell(statusColumns[i]);
    c.value = field;
    c.font = {bold:true,color:{argb:'FFFFFFFF'}};
    c.fill = {type:'pattern',pattern:'solid',fgColor:{argb:'FF203F36'}};
  });
  if (existing.every(Boolean)) sheet.eachRow((row,index) => {
    if (index <= header) return;
    statusColumns.forEach(col => {row.getCell(col).value = null; row.getCell(col).fill = undefined;});
  });
  statusColumns.forEach(col => {sheet.getColumn(col).width=23;});
  return report.clients.map(client => {
    const matches = rows.get(client.id) ?? [];
    const row = matches.length === 1 ? matches[0] : null;
    const group = row ? 'Aba 01' : (matches.length ? 'Revisar código duplicado' : 'Pendências antigas');
    const total = client.titles.reduce((sum,title) => sum+title.value,0);
    const emailText = row ? [row.getCell(columns.get('cliente')).text,columns.has('contato') ? row.getCell(columns.get('contato')).text : ''].join(' ') : '';
    const email = [...new Set(emailText.match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g) ?? [])].join(',');
    if (row) {
      ['Inadimplente',client.titles.length,total/100,new Date(isoDate(report.date)+'T00:00:00Z')].forEach((value,i) => {
        const cell = row.getCell(statusColumns[i]);
        cell.value=value;
        cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFCE6E1'}};
      });
      row.getCell(statusColumns[2]).numFmt = '"R$" #,##0.00';
      row.getCell(statusColumns[3]).numFmt = 'dd/mm/yyyy';
    }
    const entries = [...client.titles].sort((a,b) => isoDate(a.due).localeCompare(isoDate(b.due))).map(t =>
      '• '+t.due+' | '+currency(t.value)+' | competência '+t.month+(t.bill ? ' | boleto '+t.bill : ' | parcela '+t.part)
    ).join('\n');
    const message = 'Olá, equipe da '+client.name+'! Tudo bem?\n\nAqui é do financeiro da Top Control. Identificamos os seguintes títulos vencidos em aberto:\n\n'
      +entries+'\n\nTotal em aberto: '+currency(total)+'.\n\nSe o pagamento já foi realizado, por favor nos encaminhe o comprovante para conferência. '
      +'Se precisar da segunda via ou tiver alguma dúvida, estamos à disposição.\n\nFinanceiro | Top Control';
    return {...client,group,total,email,message};
  }).sort((a,b) => a.name.localeCompare(b.name,'pt-BR'));
}


