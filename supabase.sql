create table if not exists public.reservas (
  sorteo text not null check (sorteo in ('general', 'vip')),
  numero integer not null,
  nombre text not null,
  telefono text not null,
  reservado_en timestamptz not null default now(),
  primary key (sorteo, numero)
);

create or replace function public.normalizar_telefono(valor text)
returns text
language sql
immutable
as $$
  select case
    when digits like '54%' then
      case
        when substr(digits, 3, 1) = '9' then substr(digits, 4)
        else substr(digits, 3)
      end
    when digits like '9%' then substr(digits, 2)
    when digits like '0%' then substr(digits, 2)
    else digits
  end
  from (select regexp_replace(coalesce(valor, ''), '[^0-9]', '', 'g') as digits) normalized
$$;

update public.reservas
set telefono = public.normalizar_telefono(telefono);

alter table public.reservas
  add column if not exists telefono_normalizado text
  generated always as (public.normalizar_telefono(telefono)) stored;

create unique index if not exists reservas_telefono_unico
  on public.reservas (telefono_normalizado);

alter table public.reservas enable row level security;

-- Permite operación desde el navegador con la anon key.
-- Para un entorno público real, reemplazar estas políticas por RPC autenticadas
-- y no exponer datos personales mediante la API REST.
drop policy if exists "lectura reservas" on public.reservas;
create policy "lectura reservas" on public.reservas
  for select using (true);
drop policy if exists "insertar reservas" on public.reservas;
create policy "insertar reservas" on public.reservas
  for insert with check (true);
drop policy if exists "editar reservas" on public.reservas;
create policy "editar reservas" on public.reservas
  for update using (true) with check (true);
drop policy if exists "liberar reservas" on public.reservas;
create policy "liberar reservas" on public.reservas
  for delete using (true);

grant select, insert, update, delete on public.reservas to anon;
grant select, insert, update, delete on public.reservas to authenticated;
