import { callback, owner, configured, seal, open, readCookie, cookie, newChallenge } from '../server/finance-auth.mjs';

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if (req.method!=='GET') return res.status(405).end();
  const params=new URL(req.url,'https://top-control-cobrancas.vercel.app').searchParams;
  const action=params.get('action');
  if (!action) return res.json({
    enabled:configured(),
    authenticated:open(readCookie(req,'__Host-tc-finance'),'session')?.email===owner,
  });
  if (!configured()) return res.status(503).json({error:'Acesso Google ainda em configuração.'});

  if (action==='entrar') {
    const {state,verifier,challenge}=newChallenge();
    res.setHeader('Set-Cookie',cookie('__Host-tc-oauth',seal({kind:'oauth',state,verifier,expires:Date.now()+600000}),600));
    const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search=new URLSearchParams({
      client_id:process.env.GOOGLE_CLIENT_ID,redirect_uri:callback,response_type:'code',
      scope:'openid email',state,code_challenge:challenge,code_challenge_method:'S256',
      login_hint:owner,prompt:'select_account',
    });
    return res.redirect(302,url.href);
  }
  if (action!=='callback') return res.status(404).end();

  const transaction=open(readCookie(req,'__Host-tc-oauth'),'oauth');
  const cleared=cookie('__Host-tc-oauth','',0);
  res.setHeader('Set-Cookie',cleared);
  const code=params.get('code');
  if (!transaction || transaction.state!==params.get('state') || !code) return res.redirect(303,'/?acesso=erro');
  try {
    const tokenResponse=await fetch('https://oauth2.googleapis.com/token',{
      method:'POST',body:new URLSearchParams({
        code,client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri:callback,grant_type:'authorization_code',code_verifier:transaction.verifier,
      }),
    });
    if (!tokenResponse.ok) return res.redirect(303,'/?acesso=erro');
    const {access_token}=await tokenResponse.json();
    if (!access_token) return res.redirect(303,'/?acesso=erro');
    const profileResponse=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{
      headers:{Authorization:'Bearer '+access_token},
    });
    if (!profileResponse.ok) return res.redirect(303,'/?acesso=erro');
    const profile=await profileResponse.json();
    if (profile.email_verified!==true || profile.email?.toLowerCase()!==owner) return res.redirect(303,'/?acesso=negado');
    const maxAge=8*60*60;
    const session=seal({kind:'session',email:owner,expires:Date.now()+maxAge*1000});
    res.setHeader('Set-Cookie',[cleared,cookie('__Host-tc-finance',session,maxAge)]);
    return res.redirect(303,'/?acesso=ok');
  } catch { return res.redirect(303,'/?acesso=erro'); }
}
