const key='top-control-navegador-principal';
let enabled=false;

try {
  if (location.hash==='#ativar-navegador') {
    localStorage.setItem(key,'ativo');
    history.replaceState(null,'',location.pathname+location.search);
  }
  enabled=localStorage.getItem(key)==='ativo';
} catch {
  if (location.hash==='#ativar-navegador') {
    const note=document.createElement('p');
    note.textContent='Permita que este site salve dados no navegador e tente ativar novamente.';
    document.body.append(note);
  }
}

if (enabled) {
  await import('./app.mjs?v=painel-original');
  document.querySelector('main').removeAttribute('data-inativo');
}
