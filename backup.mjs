const format='top-control-cobrancas-backup';
const baseStore=['top-control-cobrancas','arquivos'];
const reportStore=['top-control-comparativo-semanal','relatorios'];
const stateKeys=['top-control-perdas-v1','top-control-titulos-com-erro-v1','top-control-cobrancas-vista'];

function access([name,storeName],mode,action) {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open(name,1);
    open.onupgradeneeded=()=>open.result.createObjectStore(storeName);
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction(storeName,mode);
      const store=tx.objectStore(storeName);
      const read=action(store);
      tx.oncomplete=()=>{db.close();resolve(read());};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  });
}

const readBase=()=>access(baseStore,'readonly',store=>{
  const value=store.get('base');
  return ()=>value.result;
});

const readReports=()=>access(reportStore,'readonly',store=>{
  const keys=store.getAllKeys();
  const reports=store.getAll();
  return ()=>keys.result.map((key,index)=>[key,reports.result[index]]);
});

function encodeBase(buffer) {
  if(!buffer) return null;
  const bytes=new Uint8Array(buffer);
  let binary='';
  for(let i=0;i<bytes.length;i+=32768) binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
  return btoa(binary);
}

function readLocal(key) {
  return JSON.parse(localStorage.getItem(key) ?? 'null');
}

export async function collectBackup() {
  const [base,reports]=await Promise.all([readBase(),readReports()]);
  const settings=Object.fromEntries(stateKeys.map(key=>[key,readLocal(key)]));
  return {format,version:1,base:encodeBase(base),reports,settings};
}

export async function restoreBackup(backup) {
  const pairs=items=>Array.isArray(items)&&items.every(item=>Array.isArray(item)&&item.length===2&&typeof item[0]==='string');
  const day=value=>typeof value==='string'&&/^\d{2}\/\d{2}\/\d{4}$/.test(value);
  if(backup?.format!==format || backup.version!==1 || !pairs(backup.reports)
      || !backup.settings || !(backup.base===null || typeof backup.base==='string')
      || !backup.reports.every(([,r])=>day(r?.date)&&Array.isArray(r.clients)
        &&r.clients.every(c=>typeof c?.name==='string'&&Array.isArray(c.titles)))
      || stateKeys.slice(0,2).some(k=>backup.settings[k]!=null&&!pairs(backup.settings[k]))) {
    throw Error('Selecione um backup válido da Central de Cobranças.');
  }
  const bytes=backup.base===null ? null : Uint8Array.from(atob(backup.base),c=>c.charCodeAt(0));
  if(bytes && (bytes[0]!==80 || bytes[1]!==75)) throw Error('O backup contém uma planilha inválida.');
  await access(reportStore,'readwrite',store=>{
    for(const [key,report] of backup.reports) {
      const existing=store.get(key);
      existing.onsuccess=()=>{
        if(!existing.result || (report.savedAt ?? 0)>(existing.result.savedAt ?? 0)) store.put(report,key);
      };
    }
    return ()=>undefined;
  });
  if(bytes) await access(baseStore,'readwrite',store=>{
    const existing=store.get('base');
    existing.onsuccess=()=>{if(!existing.result) store.put(bytes.buffer,'base');};
    return ()=>undefined;
  });
  for(const key of stateKeys.slice(0,2)) {
    if(backup.settings[key]==null) continue;
    localStorage.setItem(key,JSON.stringify([...new Map([...backup.settings[key],...(readLocal(key) ?? [])])]));
  }
  const view=stateKeys[2];
  if(backup.settings[view] && readLocal(view)==null) localStorage.setItem(view,JSON.stringify(backup.settings[view]));
}

export function setupBackup() {
  const status=document.getElementById('backup-status');
  const save=document.getElementById('export-backup');
  const input=document.getElementById('import-backup');
  save.onclick=async()=>{
    try {
      const backup=await collectBackup();
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify(backup)],{type:'application/json'}));
      link.download='Top_Control_Backup.json';
      link.click();
      const url=link.href;
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      status.textContent='Backup exportado.';
    } catch(error) {status.textContent='Não foi possível exportar. '+error.message;}
  };
  input.onchange=async()=>{
    const file=input.files[0];
    if(!file) return;
    input.disabled=true;
    try {
      await restoreBackup(JSON.parse(await file.text()));
      location.reload();
    } catch(error) {
      status.textContent='Não foi possível importar o backup. '+error.message;
      input.value='';
      input.disabled=false;
    }
  };
}
