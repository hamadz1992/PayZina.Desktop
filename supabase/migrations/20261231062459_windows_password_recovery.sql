begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists payzina_recovery;
revoke all on schema payzina_recovery from public,anon,authenticated;
create table payzina_recovery.settings (
 store_id uuid primary key references public.cloud_stores(store_id) on delete cascade,
 password_hash text not null,
 failures integer not null default 0,
 blocked_until timestamptz
);
-- Separate from pending phone approvals. A phone rotation also makes these
-- requests stale because they are bound to the previous encrypted credential.
create table payzina_recovery.requests (
 token_hash text primary key,
 store_id uuid not null references payzina_recovery.settings(store_id) on delete cascade,
 installation_id uuid not null,
 owner_id uuid not null,
 previous_fingerprint bytea not null,
 candidate text not null,
 expires_at timestamptz not null
);
create index on payzina_recovery.requests(store_id);
create index on payzina_recovery.requests(expires_at);
create table payzina_recovery.audit (
 id bigint generated always as identity primary key,
 occurred_at timestamptz not null default clock_timestamp(),
 store_id uuid, installation_id uuid, actor text not null,
 operation text not null, outcome text not null
);
create index on payzina_recovery.audit(store_id,occurred_at);
revoke all on all tables in schema payzina_recovery from public,anon,authenticated;
alter table payzina_recovery.settings enable row level security;
alter table payzina_recovery.requests enable row level security;
alter table payzina_recovery.audit enable row level security;

-- Service-only RPC. The digest is a domain-separated SHA-256 prehash so bcrypt
-- never truncates long UTF-8 passwords. Only salted bcrypt hashes are persisted.
create function public.windows_recovery_admin(p_store uuid,p_action text,p_actor text,p_digest text)
returns text language plpgsql security definer set search_path='' as $$
declare outcome text;
begin
 perform 1 from public.cloud_stores where store_id=p_store for update;
 if not found then outcome:='unknown';
 elsif p_action='status' then
  return case when exists(select from payzina_recovery.settings where store_id=p_store) then 'enabled' else 'disabled' end;
 elsif p_action='disable' then
  delete from payzina_recovery.settings where store_id=p_store;
  outcome:='disabled';
 elsif p_action='set' and p_digest ~ '^[a-f0-9]{64}$' then
  outcome:=case when exists(select from payzina_recovery.settings where store_id=p_store) then 'changed' else 'created' end;
  delete from payzina_recovery.requests where store_id=p_store;
  insert into payzina_recovery.settings(store_id,password_hash)
   values(p_store,extensions.crypt(p_digest,extensions.gen_salt('bf',11)))
   on conflict(store_id) do update set password_hash=excluded.password_hash,failures=0,blocked_until=null;
 else outcome:='invalid';
 end if;
 insert into payzina_recovery.audit(store_id,actor,operation,outcome)
 values(p_store,p_actor,p_action,outcome);
 return outcome;
end $$;

create function public.windows_recovery_rekey(p_store uuid,p_installation uuid,p_owner uuid,
 p_operation text,p_actor text,p_token_hash text,p_candidate text,p_digest text)
returns text language plpgsql security definer set search_path='' as $$
declare
 cfg payzina_recovery.settings%rowtype;
 ticket payzina_recovery.requests%rowtype;
 previous text;
 outcome text:='invalid';
begin
 <<attempt>>
 begin
  perform 1 from public.cloud_stores where store_id=p_store and installation_id=p_installation
    and owner_source_user_id=p_owner and status='active' for update;
  if not found then exit attempt; end if;
  select * into cfg from payzina_recovery.settings where store_id=p_store for update;
  if not found then exit attempt; end if;
  if cfg.blocked_until>clock_timestamp() then outcome:='locked'; exit attempt; end if;
  perform 1 from public.cloud_accounts where store_id=p_store and source_user_id=p_owner and active for update;
  if not found then exit attempt; end if;
  select secret_ciphertext into previous from public.cloud_installation_credentials
    where store_id=p_store and installation_id=p_installation for update;
  if previous is null or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' then exit attempt; end if;
  if p_operation='request' then
   if p_candidate is null or p_candidate !~ '^[A-Za-z0-9_-]{16}[.][A-Za-z0-9_-]{22}[.][A-Za-z0-9_-]{58}$' then exit attempt; end if;
   delete from payzina_recovery.requests where store_id=p_store and expires_at<=clock_timestamp();
   if (select count(*) from payzina_recovery.requests where store_id=p_store)>=12 then
    outcome:='limited'; exit attempt;
   end if;
   insert into payzina_recovery.requests values(p_token_hash,p_store,p_installation,p_owner,
    extensions.digest(previous,'sha256'),p_candidate,clock_timestamp()+interval '5 minutes');
   outcome:='created';
   exit attempt;
  end if;
  if p_operation is distinct from 'approve' then exit attempt; end if;
  -- Consume even a failed guess. Serializing on the store prevents concurrent reuse.
  delete from payzina_recovery.requests where token_hash=p_token_hash and store_id=p_store
    and installation_id=p_installation and owner_id=p_owner returning * into ticket;
  if not found or ticket.expires_at<=clock_timestamp() or ticket.previous_fingerprint<>extensions.digest(previous,'sha256')
    then outcome:='expired'; exit attempt; end if;
  if p_digest is null or p_digest !~ '^[a-f0-9]{64}$' or extensions.crypt(p_digest,cfg.password_hash)<>cfg.password_hash then
   outcome:='denied';
   if cfg.failures>=4 then
    update payzina_recovery.settings set failures=0,blocked_until=clock_timestamp()+interval '15 minutes' where store_id=p_store;
    outcome:='locked';
   else
    update payzina_recovery.settings set failures=failures+1 where store_id=p_store;
   end if;
   exit attempt;
  end if;
  update public.cloud_installation_credentials set secret_ciphertext=ticket.candidate,revoked_at=null
    where store_id=p_store and installation_id=p_installation;
  delete from payzina_recovery.requests where store_id=p_store;
  delete from public.cloud_installation_rekey_requests where store_id=p_store and installation_id=p_installation and used_at is null;
  update payzina_recovery.settings set failures=0,blocked_until=null where store_id=p_store;
  outcome:='approved';
 end attempt;
 insert into payzina_recovery.audit(store_id,installation_id,actor,operation,outcome)
 values(p_store,p_installation,p_actor,p_operation,outcome);
 return outcome;
end $$;
revoke all on function public.windows_recovery_admin(uuid,text,text,text),
 public.windows_recovery_rekey(uuid,uuid,uuid,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.windows_recovery_admin(uuid,text,text,text),
 public.windows_recovery_rekey(uuid,uuid,uuid,text,text,text,text,text) to service_role;
commit;
