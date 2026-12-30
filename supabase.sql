-- El índice antiguo global debe eliminarse antes de recrear la restricción por sorteo.
drop index if exists public.reservas_telefono_unico;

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
  select
    case
      when substr(digits, 1, 2) = '11'
        and substr(digits, 3, 2) = '15'
        then substr(digits, 1, 2) || substr(digits, 5)
      when substr(digits, 4, 2) = '15'
        then substr(digits, 1, 3) || substr(digits, 6)
      when substr(digits, 5, 2) = '15'
        then substr(digits, 1, 4) || substr(digits, 7)
      else digits
    end
  from (
    select case
      when raw like '54%' then
        case
          when substr(raw, 3, 1) = '9' then substr(raw, 4)
          else substr(raw, 3)
        end
      when raw like '9%' then substr(raw, 2)
      when raw like '0%' then substr(raw, 2)
      else raw
    end as digits
    from (
      select regexp_replace(coalesce(valor, ''), '[^0-9]', '', 'g') as raw
    ) cleaned
  ) normalized
$$;

update public.reservas
set telefono = public.normalizar_telefono(telefono);

alter table public.reservas
  add column if not exists telefono_normalizado text
  generated always as (public.normalizar_telefono(telefono)) stored;

drop index if exists public.reservas_telefono_unico;

create unique index if not exists reservas_sorteo_telefono_unico
  on public.reservas (sorteo, telefono_normalizado);

create or replace function public.bloquear_telefono_duplicado()
returns trigger
language plpgsql
as $$
begin
  if exists (
    select 1
    from public.reservas existente
    where existente.sorteo = new.sorteo
      and existente.telefono_normalizado =
        public.normalizar_telefono(new.telefono)
      and not (
        existente.sorteo = new.sorteo
        and existente.numero = new.numero
      )
  ) then
    raise exception 'Este teléfono ya tiene un número reservado.'
      using errcode = '23505';
  end if;

  if new.sorteo = 'vip' and not exists (
    select 1
    from public.reservas general
    where general.sorteo = 'general'
      and general.telefono_normalizado =
        public.normalizar_telefono(new.telefono)
  ) then
    raise exception 'Para participar en VIP primero necesitás tener un número reservado en el sorteo General.'
      using errcode = '23514';
  end if;

  new.telefono = public.normalizar_telefono(new.telefono);
  return new;
end;
$$;

drop trigger if exists reservas_bloquear_telefono_duplicado on public.reservas;
create trigger reservas_bloquear_telefono_duplicado
  before insert or update of nombre, telefono, sorteo, numero
  on public.reservas
  for each row
  execute function public.bloquear_telefono_duplicado();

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
