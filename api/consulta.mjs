import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

function matches(value, expected) {
  if (!value || !expected) return false;
  const digest = text => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(value), digest(expected));
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const url = process.env.NEXT_PUBLIC_STORAGE_SUPABASE_URL;
  const key = process.env.STORAGE_SUPABASE_SERVICE_ROLE_KEY;
  const publishCode = process.env.TOP_CONTROL_PUBLISH_CODE;
  if (!url || !key || !publishCode) return res.status(503).json({error:'Consulta ainda em configuração.'});

  const readCode = createHmac('sha256', publishCode).update('top-control-consulta-v1').digest('base64url');
  const bearer = req.headers.authorization?.replace(/^Bearer /, '');
  const headers = {apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
  const endpoint = new URL('/rest/v1/painel_consulta', url);
  try {
    if (req.method === 'GET') {
      if (!matches(bearer, readCode)) return res.status(403).json({error:'Link de consulta inválido.'});
      endpoint.search = 'id=eq.1&select=conteudo,atualizado_em';
      const response = await fetch(endpoint, {headers});
      if (!response.ok) throw Error();
      const [item] = await response.json();
      return item ? res.json(item) : res.status(404).json({error:'O Financeiro ainda precisa publicar o primeiro relatório.'});
    }
    if (req.method !== 'POST') return res.status(405).end();
    if (!matches(bearer, publishCode)) return res.status(403).json({error:'Código de publicação inválido.'});
    const data = req.body;
    if (!data || typeof data.date !== 'string' || !Array.isArray(data.clients) || !Array.isArray(data.periods) || !Array.isArray(data.losses)) {
      return res.status(400).json({error:'Relatório inválido.'});
    }
    const response = await fetch(endpoint,{
      method:'POST',headers:{...headers,Prefer:'resolution=merge-duplicates'},
      body:JSON.stringify({id:1,conteudo:data,atualizado_em:new Date().toISOString()}),
    });
    if (!response.ok) throw Error();
    return res.json({readCode});
  } catch {
    return res.status(502).json({error:'A base compartilhada está indisponível.'});
  }
}
