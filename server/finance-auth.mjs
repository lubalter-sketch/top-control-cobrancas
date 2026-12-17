import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const origin='https://top-control-cobrancas.vercel.app';
export const owner='bpo@tcplan.com.br';
export const callback=origin+'/api/financeiro?action=callback';
export const configured=()=>Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

function signature(value) {
  return createHmac('sha256',process.env.GOOGLE_CLIENT_SECRET).update('top-control-v1:'+value).digest('base64url');
}

export function seal(data) {
  const value=Buffer.from(JSON.stringify(data)).toString('base64url');
  return value+'.'+signature(value);
}

export function open(cookie,kind) {
  if (!configured() || !cookie) return null;
  const [value,sig,extra]=cookie.split('.');
  if (!value || !/^[A-Za-z0-9_-]{43}$/.test(sig ?? '') || extra!==undefined) return null;
  const expected=signature(value);
  if (sig.length!==expected.length || !timingSafeEqual(Buffer.from(sig),Buffer.from(expected))) return null;
  try {
    const data=JSON.parse(Buffer.from(value,'base64url'));
    return data.kind===kind && data.expires>Date.now() ? data : null;
  } catch { return null; }
}

export function readCookie(req,name) {
  return req.headers.cookie?.split(';').map(part=>part.trim()).find(part=>part.startsWith(name+'='))?.slice(name.length+1);
}

export function cookie(name,value,maxAge) {
  return name+'='+value+'; Max-Age='+maxAge+'; Path=/; Secure; HttpOnly; SameSite=Lax';
}

export function canPublish(req) {
  return req.headers.origin===origin && open(readCookie(req,'__Host-tc-finance'),'session')?.email===owner;
}

export function newChallenge() {
  const state=randomBytes(32).toString('base64url');
  const verifier=randomBytes(32).toString('base64url');
  const challenge=createHash('sha256').update(verifier).digest('base64url');
  return {state,verifier,challenge};
}
