create table public.desktop_licenses (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  kind text not null check (kind in ('online','offline')),
  device_code text unique check (device_code ~ '^PZ-([A-F0-9]{4}-){7}[A-F0-9]{4}$'),
  issued_at timestamptz not null default now(),
  activated_at timestamptz,
  check ((device_code is null) = (activated_at is null)),
  check (kind = 'online' or device_code is not null)
);
alter table public.desktop_licenses enable row level security;
revoke all on public.desktop_licenses from public, anon, authenticated, service_role;
grant select, insert, update(device_code, activated_at) on public.desktop_licenses to service_role;

-- A bound device cannot be changed, even by a second concurrent request.
create function public.guard_desktop_license_binding() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.device_code is not null then raise exception 'Already activated'; end if;
  return new;
end;
$$;
revoke all on function public.guard_desktop_license_binding() from public, anon, authenticated;
create trigger guard_desktop_license_binding before update on public.desktop_licenses
for each row execute function public.guard_desktop_license_binding();
