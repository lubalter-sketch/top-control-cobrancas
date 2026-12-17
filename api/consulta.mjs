import { createHash, timingSafeEqual } from 'node:crypto';
import { get, put } from '@vercel/blob';
import { configured, canPublish } from '../server/finance-auth.mjs';

const filename = 'relatorio-publicado.json';
const hash = value => createHash('sha256').update(value).digest();

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (!process.env.BLOB_READ_WRITE_TOKEN) return res.status(503).json({error:'Armazenamento ainda em configuração.'});

  try {
    if (req.method === 'GET') {
      const report = await get(filename, {access:'private',useCache:false});
      if (!report) return res.status(404).json({error:'O Financeiro ainda precisa publicar o primeiro relatório.'});
      return res.json(await new Response(report.stream).json());
    }
    if (req.method !== 'POST') return res.status(405).end();
    const code = process.env.TOP_CONTROL_PUBLISH_CODE;
    const supplied = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    const authorized=configured() ? canPublish(req) : code && supplied && timingSafeEqual(hash(code),hash(supplied));
    if (!authorized) return res.status(403).json({error:configured()
      ? 'Entre com a conta Google autorizada para atualizar.'
      : 'Código de publicação inválido.'});

    const data = req.body;
    if (!data || !/^\d{2}\/\d{2}\/\d{4}$/.test(data.date) ||
        !Array.isArray(data.clients) || !Array.isArray(data.periods) || !Array.isArray(data.losses)) {
      return res.status(400).json({error:'Relatório inválido.'});
    }
    const conteudo = {
      date:data.date,
      clients:data.clients.map(({id,name,group,total,titles})=>({
        id,name,group,total,titles:titles.map(({due,month,value})=>({due,month,value})),
      })),
      periods:data.periods.map(({from,to,received,pending,previous,remaining,added,increase,emissionFrom,emissionTo,rows})=>({
        from,to,received,pending,previous,remaining,added,increase,emissionFrom,emissionTo,
        rows:rows?.map(({name,before,received,pending,added,increase})=>({name,before,received,pending,added,increase})),
      })),
      losses:data.losses.map(({id,name,amount,count})=>({id,name,amount,count})),
    };
    await put(filename,JSON.stringify({conteudo,atualizado_em:new Date().toISOString()}),{
      access:'private',addRandomSuffix:false,allowOverwrite:true,contentType:'application/json',
    });
    return res.json({published:true});
  } catch {
    return res.status(502).json({error:'A base compartilhada está indisponível.'});
  }
}
