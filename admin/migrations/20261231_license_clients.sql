create table public.desktop_license_clients (
 device_code text primary key check(device_code ~ '^PZ-([0-9A-F]{4}-){7}[0-9A-F]{4}$'),
 customer text not null default '' check(length(customer)<=100),
 shop text not null default '' check(length(shop)<=120),
 phone text not null default '' check(length(phone)<=30),
 notes text not null default '' check(length(notes)<=1000)
);
create table public.desktop_license_events (
 id uuid primary key default gen_random_uuid(),
 device_code text not null,
 product text not null,
 action text not null check(action in ('reissue','transfer')),
 target text check(target<>device_code and target ~ '^PZ-([0-9A-F]{4}-){7}[0-9A-F]{4}$'),
 actor text not null,
 created_at timestamptz not null default now(),
 closed_at timestamptz,
 check ((action='transfer')=(target is not null)),
 foreign key(device_code,product) references public.desktop_licenses(device_code,product)
);
create unique index one_open_transfer on public.desktop_license_events(device_code,product)
 where action='transfer' and closed_at is null;
create index device_history on public.desktop_license_events(device_code,created_at desc);
alter table public.desktop_license_clients enable row level security;
alter table public.desktop_license_events enable row level security;
create view public.desktop_license_directory with (security_invoker=true) as
select d.*,c.customer,c.shop,c.phone,c.notes,
 regexp_replace(c.phone,'[^0-9]','','g') phone_digits,
 exists(select from public.desktop_license_events e where e.device_code=d.device_code
 and e.action='transfer' and e.closed_at is null) pending
from (
 select device_code,max(activated_at) last_activity,
 jsonb_object_agg(product,jsonb_build_object('issued',issued_at,'activated',activated_at,'kind',kind)) licenses
 from public.desktop_licenses where device_code is not null group by device_code
) d left join public.desktop_license_clients c using(device_code);
revoke all on public.desktop_license_directory,public.desktop_license_clients,public.desktop_license_events from public,anon,authenticated,service_role;
grant select on public.desktop_license_directory to service_role;
grant select,insert,update on public.desktop_license_clients to service_role;
grant select,insert,update(closed_at) on public.desktop_license_events to service_role;
