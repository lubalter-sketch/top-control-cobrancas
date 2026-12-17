create table if not exists public.painel_consulta (
  id smallint primary key check (id = 1),
  conteudo jsonb not null,
  atualizado_em timestamptz not null
);
alter table public.painel_consulta enable row level security;
revoke all on public.painel_consulta from public, anon, authenticated;
grant select, insert, update on public.painel_consulta to service_role;
