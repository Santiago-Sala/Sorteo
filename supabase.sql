create table if not exists public.reservas (
  sorteo text not null check (sorteo in ('general', 'vip')),
  numero integer not null,
  nombre text not null,
  telefono text not null,
  reservado_en timestamptz not null default now(),
  primary key (sorteo, numero)
);

drop trigger if exists reservas_bloquear_telefono_duplicado on public.reservas;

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
drop index if exists public.reservas_sorteo_telefono_unico;

create or replace function public.bloquear_telefono_duplicado()
returns trigger
language plpgsql
as $$
declare
  telefono_limpio text;
  cantidad_reservas integer;
  limite_reservas integer;
begin
  telefono_limpio := public.normalizar_telefono(new.telefono);
  limite_reservas := case when new.sorteo = 'vip' then 2 else 1 end;

  perform pg_advisory_xact_lock(
    hashtextextended(new.sorteo || ':' || telefono_limpio, 0)
  );

  select count(*)
  into cantidad_reservas
    from public.reservas existente
  where existente.sorteo = new.sorteo
    and existente.telefono_normalizado = telefono_limpio
    and not (
      tg_op = 'UPDATE'
      and existente.sorteo = old.sorteo
      and existente.numero = old.numero
    );

  if cantidad_reservas >= limite_reservas then
    raise exception 'Límite de reservas alcanzado para este teléfono.'
      using errcode = '23505';
  end if;

  new.telefono = telefono_limpio;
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

alter table public.reservas replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'reservas'
  ) then
    alter publication supabase_realtime add table public.reservas;
  end if;
end;
$$;

create or replace function public.reservar_sorteo(
  p_sorteo text,
  p_numero integer,
  p_nombre text,
  p_telefono text
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  telefono_limpio text;
  reservado_existente integer;
  cantidad_reservas integer;
  limite_reservas integer;
  reservado_en_resultado timestamptz;
  nuevo_nombre text;
begin
  if p_sorteo not in ('general', 'vip') then
    return jsonb_build_object('status', 'datos_invalidos');
  end if;

  telefono_limpio := public.normalizar_telefono(p_telefono);
  nuevo_nombre := btrim(coalesce(p_nombre, ''));

  if nuevo_nombre = '' or telefono_limpio = '' then
    return jsonb_build_object('status', 'datos_invalidos');
  end if;

  limite_reservas := case when p_sorteo = 'vip' then 2 else 1 end;

  perform pg_advisory_xact_lock(
    hashtextextended(p_sorteo || ':' || telefono_limpio, 0)
  );

  select numero
  into reservado_existente
  from public.reservas
  where sorteo = p_sorteo and numero = p_numero;

  if reservado_existente is not null then
    return jsonb_build_object(
      'status', 'numero_reservado',
      'numero', reservado_existente
    );
  end if;

  select count(*), coalesce(min(numero), 0)
  into cantidad_reservas, reservado_existente
  from public.reservas existente
  where existente.sorteo = p_sorteo
    and existente.telefono_normalizado = telefono_limpio;

  if cantidad_reservas >= limite_reservas then
    return jsonb_build_object(
      'status',
      'limite_reservas',
      'numero',
      reservado_existente
    );
  end if;

  begin
    insert into public.reservas (
      sorteo,
      numero,
      nombre,
      telefono
    )
    values (
      p_sorteo,
      p_numero,
      nuevo_nombre,
      telefono_limpio
    )
    returning reservado_en into reservado_en_resultado;
  exception
    when unique_violation then
      select numero
      into reservado_existente
      from public.reservas
      where sorteo = p_sorteo and numero = p_numero;

      if reservado_existente is not null then
        return jsonb_build_object(
          'status', 'numero_reservado',
          'numero', reservado_existente
        );
      end if;

      select count(*), coalesce(min(numero), 0)
      into cantidad_reservas, reservado_existente
      from public.reservas existente
      where existente.sorteo = p_sorteo
        and existente.telefono_normalizado = telefono_limpio;

      if cantidad_reservas >= limite_reservas then
        return jsonb_build_object(
          'status', 'limite_reservas',
          'numero', reservado_existente
        );
      end if;

      return jsonb_build_object('status', 'numero_reservado');
  end;

  return jsonb_build_object(
    'status', 'reservado',
    'numero', p_numero,
    'reservado_en', reservado_en_resultado
  );
end;
$$;

grant execute on function public.reservar_sorteo(text, integer, text, text)
to anon, authenticated;
