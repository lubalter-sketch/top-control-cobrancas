const status = document.getElementById('consulta-status');
const results = document.getElementById('consulta-resultados');
const format = new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'});
const money = value => format.format(value / 100);

function section(title, columns, rows) {
  const card = document.createElement('section');
  card.className = 'card';
  const heading = document.createElement('h2');
  heading.textContent = title;
  const wrapper = document.createElement('div');
  wrapper.className = 'table-scroll';
  const table = document.createElement('table');
  const header = table.createTHead().insertRow();
  for (const label of columns) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    header.append(cell);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  wrapper.append(table);
  card.append(heading, wrapper);
  results.append(card);
}

async function refreshPublished() {
  const sectionElement = document.getElementById('consulta-publica');
  try {
    const response = await fetch('/api/consulta', {cache:'no-store'});
    const payload = await response.json();
    if (response.status === 404) return;
    if (!response.ok) throw Error(payload.error);
    const {date, clients, periods, losses} = payload.conteudo;
    const total = clients.reduce((sum, client) => sum + client.total, 0);
    results.replaceChildren();
    status.textContent = 'Relatório publicado de '+date+' · '+clients.length+' clientes · '+money(total)+' em aberto';
    section('Pendências', ['Cliente','Grupo','Vencimento','Competência','Valor'], clients.flatMap(client =>
      client.titles.map(title => [client.name,client.group,title.due,title.month,money(title.value)])));
    section('Histórico de recebidos', ['Período','Recebido por comparação','Saldo pendente'], periods.map(period =>
      [period.from+' → '+period.to,money(period.received),money(period.pending)]));
    section('Perdas', ['Cliente','Valor'], losses.map(loss => [loss.name,money(loss.amount)]));
  } catch (error) {
    status.textContent = 'Não foi possível consultar o relatório publicado. '+error.message;
  }
  sectionElement.hidden = false;
}

refreshPublished();
window.addEventListener('reportpublished',refreshPublished);
