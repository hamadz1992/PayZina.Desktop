begin;
create table payzina_recovery.approvals (
 id uuid primary key,
 store_id uuid not null references public.cloud_stores(store_id) on delete cascade,
 installation_id uuid not null, owner_id uuid not null,
 device_label text not null check(length(device_label) between 1 and 80),
 proof text not null, code_mac text not null, previous bytea not null,
 attempts integer not null default 0,
 state text not null default 'pending' check(state in ('pending','approved','rejected','used')),
 expires_at timestamptz not null default clock_timestamp()+interval '5 minutes'
);
alter table payzina_recovery.approvals enable row level security;
revoke all on payzina_recovery.approvals from public,anon,authenticated;
create index on payzina_recovery.approvals(store_id,expires_at);
create index on payzina_recovery.approvals(expires_at);

create function public.windows_code_admin(p_action text,p_actor text,p_id uuid,p_store uuid,p_mac text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r payzina_recovery.approvals%rowtype; outcome text:='expired';
begin
 if p_action='list' then
  return coalesce((select jsonb_agg(x) from (
    select a.id,a.store_id,a.installation_id,s.display_name,a.device_label,a.expires_at
    from payzina_recovery.approvals a join public.cloud_stores s using(store_id,installation_id)
    join public.cloud_installation_credentials c using(store_id,installation_id)
    where a.state='pending' and a.expires_at>clock_timestamp() and s.status='active'
     and a.owner_id=s.owner_source_user_id and a.previous=extensions.digest(c.secret_ciphertext,'sha256')
    order by a.expires_at desc limit 100
  ) x),'[]'::jsonb);
 end if;
 select * into r from payzina_recovery.approvals where id=p_id and store_id=p_store for update;
 if found and r.expires_at>clock_timestamp() and r.state='pending' then
  if p_action='reject' then outcome:='rejected';
  elsif p_action='approve' and r.code_mac=p_mac then outcome:='approved';
  elsif p_action='approve' then
   outcome:=case when r.attempts>=4 then 'rejected' else 'wrong' end;
   update payzina_recovery.approvals set attempts=attempts+1 where id=p_id;
  end if;
  if outcome in ('approved','rejected') then
   update payzina_recovery.approvals set state=outcome where id=p_id;
  end if;
 end if;
 insert into payzina_recovery.audit(store_id,installation_id,actor,operation,outcome)
 values(p_store,r.installation_id,p_actor,'code_'||p_action,outcome);
 return to_jsonb(outcome);
end $$;

-- Only the originating computer can finish an approved request. No secret
-- is changed when an admin approves a request for a computer now offline.
create function public.windows_code_rekey(p_action text,p_actor text,p_id uuid,p_store uuid,
 p_installation uuid,p_owner uuid,p_label text,p_proof text,p_mac text,p_candidate text)
returns text language plpgsql security definer set search_path='' as $$
declare r payzina_recovery.approvals%rowtype; fingerprint bytea; outcome text:='expired';
begin
 <<attempt>>
 begin
  if p_action='poll' then
   select * into r from payzina_recovery.approvals where id=p_id and proof=p_proof
    and store_id=p_store and installation_id=p_installation and owner_id=p_owner;
   if not found or r.expires_at<=clock_timestamp() then return 'expired'; end if;
   if r.state='pending' then return 'pending'; end if;
   if r.state='rejected' then return 'rejected'; end if;
   if r.state<>'approved' then return 'expired'; end if;
  end if;
  perform 1 from public.cloud_stores where store_id=p_store and installation_id=p_installation
   and owner_source_user_id=p_owner and status='active' for update;
  if not found then exit attempt; end if;
  perform 1 from public.cloud_accounts where store_id=p_store and source_user_id=p_owner and active for update;
  if not found then exit attempt; end if;
  select extensions.digest(secret_ciphertext,'sha256') into fingerprint from public.cloud_installation_credentials
    where store_id=p_store and installation_id=p_installation for update;
  if fingerprint is null then exit attempt; end if;
  if p_action='start' then
   delete from payzina_recovery.approvals where expires_at<clock_timestamp()-interval '1 hour';
   if (select count(*) from payzina_recovery.approvals where store_id=p_store
       and expires_at>clock_timestamp()-interval '10 minutes')>=5 then
    outcome:='limited'; exit attempt;
   end if;
   insert into payzina_recovery.approvals(id,store_id,installation_id,owner_id,device_label,proof,code_mac,previous)
   values(p_id,p_store,p_installation,p_owner,p_label,p_proof,p_mac,fingerprint);
   outcome:='created';
  elsif p_action='poll' and p_candidate ~ '^[A-Za-z0-9_-]{16}[.][A-Za-z0-9_-]{22}[.][A-Za-z0-9_-]{58}$' then
   update payzina_recovery.approvals set state='used' where id=p_id and state='approved'
    and previous=fingerprint and expires_at>clock_timestamp() and proof=p_proof;
   if not found then exit attempt; end if;
   update public.cloud_installation_credentials set secret_ciphertext=p_candidate,revoked_at=null
    where store_id=p_store and installation_id=p_installation;
   update payzina_recovery.approvals set state='rejected' where store_id=p_store and state in ('pending','approved');
   delete from payzina_recovery.requests where store_id=p_store;
   delete from public.cloud_installation_rekey_requests where store_id=p_store and installation_id=p_installation and used_at is null;
   outcome:='completed';
  end if;
 end attempt;
 insert into payzina_recovery.audit(store_id,installation_id,actor,operation,outcome)
 values(p_store,p_installation,p_actor,'code_'||p_action,outcome);
 return outcome;
end $$;
revoke all on function public.windows_code_admin(text,text,uuid,uuid,text),
 public.windows_code_rekey(text,text,uuid,uuid,uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.windows_code_admin(text,text,uuid,uuid,text),
 public.windows_code_rekey(text,text,uuid,uuid,uuid,uuid,text,text,text,text) to service_role;
commit;
