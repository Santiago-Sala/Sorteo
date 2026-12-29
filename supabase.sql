create table if not exists public.reservas (
  sorteo text not null check (sorteo in ('general', 'vip')),
  numero integer not null,
  nombre text not null,
  telefono text not null,
  reservado_en timestamptz not null default now(),
  primary key (sorteo, numero)
);

-- Un teléfono puede tener un único número en ambos sorteos.
create unique index if not exists reservas_telefono_unico
  on public.reservas (telefono);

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
