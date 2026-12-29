-- Crônicas do Mestre v2 — schema inicial multiplayer
create extension if not exists pgcrypto;

create table if not exists public.game_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  owner_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'lobby' check (status in ('lobby','active','paused','finished')),
  phase text not null default 'lobby' check (phase in ('lobby','exploration','combat')),
  round_number integer not null default 0 check (round_number >= 0),
  current_turn_id uuid,
  turn_order uuid[] not null default '{}',
  pending_action jsonb,
  game_state jsonb not null default '{}'::jsonb,
  revision bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.game_room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  player_name text not null check (char_length(player_name) between 1 and 24),
  character jsonb not null default '{}'::jsonb,
  seat integer not null check (seat between 1 and 5),
  connected boolean not null default true,
  joined_at timestamptz not null default now(),
  unique (room_id, user_id),
  unique (room_id, seat)
);

alter table public.game_rooms
  add constraint game_rooms_current_turn_member_fk
  foreign key (current_turn_id) references public.game_room_members(id)
  on delete set null deferrable initially deferred;

create table if not exists public.game_events (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  revision bigint not null,
  actor_member_id uuid references public.game_room_members(id) on delete set null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (room_id, revision)
);

create index if not exists game_room_members_user_idx on public.game_room_members(user_id);
create index if not exists game_events_room_revision_idx on public.game_events(room_id, revision);

alter table public.game_rooms enable row level security;
alter table public.game_room_members enable row level security;
alter table public.game_events enable row level security;

-- Helper SECURITY DEFINER evita recursão nas policies de game_room_members.
create or replace function public.is_game_room_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from public.game_room_members m
    where m.room_id = p_room_id and m.user_id = auth.uid()
  );
$$;
revoke all on function public.is_game_room_member(uuid) from public;
grant execute on function public.is_game_room_member(uuid) to authenticated;

-- Acesso de leitura apenas para membros autenticados da sala.
drop policy if exists "room members can read rooms" on public.game_rooms;
create policy "room members can read rooms" on public.game_rooms
for select to authenticated
using (public.is_game_room_member(id));

drop policy if exists "members can read room roster" on public.game_room_members;
create policy "members can read room roster" on public.game_room_members
for select to authenticated
using (public.is_game_room_member(room_id));

drop policy if exists "members can read room events" on public.game_events;
create policy "members can read room events" on public.game_events
for select to authenticated
using (public.is_game_room_member(room_id));

-- Escritas de estado são feitas somente por RPCs SECURITY DEFINER.
revoke insert, update, delete on public.game_rooms from anon, authenticated;
revoke insert, update, delete on public.game_room_members from anon, authenticated;
revoke insert, update, delete on public.game_events from anon, authenticated;

create or replace function public.create_game_room(p_player_name text, p_character jsonb default '{}'::jsonb)
returns table(room_id uuid, room_code text, member_id uuid)
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_user uuid := auth.uid();
  v_room_id uuid;
  v_code text;
  v_member_id uuid;
  v_attempt integer := 0;
begin
  if v_user is null then raise exception 'Autenticação necessária.'; end if;
  if length(trim(coalesce(p_player_name,''))) not between 1 and 24 then
    raise exception 'Nome deve ter entre 1 e 24 caracteres.';
  end if;
  loop
    v_code := upper(substr(encode(gen_random_bytes(4),'hex'),1,6));
    begin
      insert into game_rooms(room_code, owner_id) values (v_code, v_user)
      returning id into v_room_id;
      exit;
    exception when unique_violation then
      v_attempt := v_attempt + 1;
      if v_attempt > 10 then raise exception 'Não foi possível gerar código de sala.'; end if;
    end;
  end loop;
  insert into game_room_members(room_id,user_id,player_name,character,seat)
  values (v_room_id,v_user,trim(p_player_name),coalesce(p_character,'{}'::jsonb),1)
  returning id into v_member_id;
  return query select v_room_id,v_code,v_member_id;
end;
$$;

create or replace function public.join_game_room(p_room_code text, p_player_name text, p_character jsonb default '{}'::jsonb)
returns table(room_id uuid, room_code text, member_id uuid, seat integer)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room game_rooms%rowtype;
  v_member_id uuid;
  v_seat integer;
begin
  if v_user is null then raise exception 'Autenticação necessária.'; end if;
  if length(trim(coalesce(p_player_name,''))) not between 1 and 24 then
    raise exception 'Nome deve ter entre 1 e 24 caracteres.';
  end if;
  select * into v_room from game_rooms
  where room_code = upper(trim(p_room_code)) for update;
  if not found then raise exception 'Sala não encontrada.'; end if;
  if v_room.status not in ('lobby','active') then raise exception 'Esta sala não aceita jogadores.'; end if;
  if exists(select 1 from game_room_members where room_id=v_room.id and user_id=v_user) then
    update game_room_members set connected=true
    where room_id=v_room.id and user_id=v_user
    returning id, seat into v_member_id, v_seat;
    return query select v_room.id,v_room.room_code,v_member_id,v_seat;
    return;
  end if;
  select coalesce(max(seat),0)+1 into v_seat from game_room_members where room_id=v_room.id;
  if v_seat > 5 then raise exception 'A sala já atingiu o limite de cinco jogadores.'; end if;
  insert into game_room_members(room_id,user_id,player_name,character,seat)
  values(v_room.id,v_user,trim(p_player_name),coalesce(p_character,'{}'::jsonb),v_seat)
  returning id into v_member_id;
  return query select v_room.id,v_room.room_code,v_member_id,v_seat;
end;
$$;

create or replace function public.start_exploration(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_room game_rooms%rowtype;
  v_order uuid[];
begin
  if auth.uid() is null then raise exception 'Autenticação necessária.'; end if;
  select * into v_room from game_rooms where id=p_room_id for update;
  if not found then raise exception 'Sala não encontrada.'; end if;
  if not exists(select 1 from game_room_members where room_id=p_room_id and user_id=auth.uid()) then
    raise exception 'Você não pertence a esta sala.';
  end if;
  if v_room.phase <> 'lobby' then raise exception 'A exploração já foi iniciada.'; end if;
  select array_agg(id order by joined_at, seat) into v_order
  from game_room_members where room_id=p_room_id and connected;
  if coalesce(array_length(v_order,1),0)=0 then raise exception 'A sala está vazia.'; end if;
  update game_rooms set phase='exploration',status='active',round_number=1,
    turn_order=v_order,current_turn_id=v_order[1],revision=revision+1,updated_at=now()
  where id=p_room_id returning * into v_room;
  insert into game_events(room_id,revision,event_type,payload)
  values(p_room_id,v_room.revision,'exploration_started',jsonb_build_object('turn_order',v_order));
  return jsonb_build_object('phase',v_room.phase,'round',v_room.round_number,'turn_order',v_order,'current_turn_id',v_room.current_turn_id,'revision',v_room.revision);
end;
$$;

create or replace function public.submit_exploration_action(p_room_id uuid, p_action text, p_action_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_room game_rooms%rowtype;
  v_member game_room_members%rowtype;
  v_pending jsonb;
begin
  if auth.uid() is null then raise exception 'Autenticação necessária.'; end if;
  select * into v_room from game_rooms where id=p_room_id for update;
  if not found then raise exception 'Sala não encontrada.'; end if;
  select * into v_member from game_room_members
    where room_id=p_room_id and user_id=auth.uid() and connected;
  if not found then raise exception 'Jogador não está conectado à sala.'; end if;
  if v_room.phase <> 'exploration' then raise exception 'A sala não está em exploração.'; end if;
  if v_room.current_turn_id <> v_member.id then raise exception 'Não é a sua vez.'; end if;
  if v_room.pending_action is not null then raise exception 'Já existe uma ação em processamento.'; end if;
  if length(trim(coalesce(p_action,''))) not between 1 and 500 then raise exception 'Ação inválida.'; end if;
  v_pending := jsonb_build_object('id',p_action_id,'member_id',v_member.id,'text',trim(p_action),'status','processing');
  update game_rooms set pending_action=v_pending,revision=revision+1,updated_at=now()
    where id=p_room_id returning * into v_room;
  insert into game_events(room_id,revision,actor_member_id,event_type,payload)
  values(p_room_id,v_room.revision,v_member.id,'player_action_submitted',v_pending);
  return v_pending || jsonb_build_object('revision',v_room.revision);
end;
$$;

-- Somente backend confiável com service role deve concluir uma ação após a IA
-- retornar e o motor validar as alterações mecânicas.
create or replace function public.complete_exploration_action(p_room_id uuid, p_action_id text, p_master_result jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_room game_rooms%rowtype;
  v_active uuid[];
  v_pos integer;
  v_next uuid;
begin
  if auth.role() <> 'service_role' then raise exception 'Somente o servidor pode concluir ações.'; end if;
  select * into v_room from game_rooms where id=p_room_id for update;
  if not found or v_room.phase <> 'exploration' then raise exception 'Estado de partida inválido.'; end if;
  if v_room.pending_action is null or v_room.pending_action->>'id' <> p_action_id then
    raise exception 'Ação pendente não corresponde.';
  end if;
  select array_agg(u.id order by array_position(v_room.turn_order,u.id))
    into v_active
  from unnest(v_room.turn_order) as u(id)
  join game_room_members m on m.id=u.id
  where m.room_id=p_room_id and m.connected;
  if coalesce(array_length(v_active,1),0)=0 then
    v_next := null;
  else
    v_pos := array_position(v_active,v_room.current_turn_id);
    if v_pos is null or v_pos >= array_length(v_active,1) then
      v_next := v_active[1];
    else
      v_next := v_active[v_pos+1];
    end if;
  end if;
  update game_rooms set pending_action=null,current_turn_id=v_next,
    round_number=case when v_next is not null and v_next=v_active[1] then round_number+1 else round_number end,
    game_state=game_state || jsonb_build_object('last_master_result',coalesce(p_master_result,'{}'::jsonb)),
    revision=revision+1,updated_at=now()
  where id=p_room_id returning * into v_room;
  insert into game_events(room_id,revision,event_type,payload)
  values(p_room_id,v_room.revision,'master_action_completed',
    jsonb_build_object('action_id',p_action_id,'result',coalesce(p_master_result,'{}'::jsonb),'current_turn_id',v_room.current_turn_id,'round',v_room.round_number));
  return jsonb_build_object('phase',v_room.phase,'round',v_room.round_number,'current_turn_id',v_room.current_turn_id,'revision',v_room.revision,'master_result',coalesce(p_master_result,'{}'::jsonb));
end;
$$;

revoke all on function public.create_game_room(text,jsonb) from public;
revoke all on function public.join_game_room(text,text,jsonb) from public;
revoke all on function public.start_exploration(uuid) from public;
revoke all on function public.submit_exploration_action(uuid,text,text) from public;
revoke all on function public.complete_exploration_action(uuid,text,jsonb) from public;
grant execute on function public.create_game_room(text,jsonb) to authenticated;
grant execute on function public.join_game_room(text,text,jsonb) to authenticated;
grant execute on function public.start_exploration(uuid) to authenticated;
grant execute on function public.submit_exploration_action(uuid,text,text) to authenticated;
grant execute on function public.complete_exploration_action(uuid,text,jsonb) to service_role;

-- Realtime: eventos e roster são publicados; estado da sala é consultado via RLS.
do $$
begin
  alter publication supabase_realtime add table public.game_room_members;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.game_events;
exception when duplicate_object then null;
end $$;
