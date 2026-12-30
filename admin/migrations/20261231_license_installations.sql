create table public.desktop_license_installations (
 device_code text primary key,
 product text not null default 'desktop' check(product='desktop'),
 installation_id uuid not null,
 store_id uuid,
 shop_name text not null check(length(shop_name)<=120),
 computer_name text not null check(length(computer_name)<=100),
 app_version text not null check(length(app_version)<=40),
 reported_at timestamptz not null,
 foreign key(device_code,product) references public.desktop_licenses(device_code,product)
);
alter table public.desktop_license_installations enable row level security;
revoke all on public.desktop_license_installations from public,anon,authenticated,service_role;
grant select,insert,update on public.desktop_license_installations to service_role;
-- Display metadata only. It never grants access to a store or modifies entitlements.
create or replace view public.desktop_license_directory with (security_invoker=true) as
select d.*,c.customer,c.shop,c.phone,c.notes,
 regexp_replace(c.phone,'[^0-9]','','g') phone_digits,
 exists(select from public.desktop_license_events e where e.device_code=d.device_code
 and e.action='transfer' and e.closed_at is null) pending,
 i.installation_id,i.computer_name,i.app_version,i.reported_at,
 coalesce(nullif(i.shop_name,''),s.display_name) reported_shop,
 s.store_id linked_store_id
from (
 select device_code,max(activated_at) last_activity,
 jsonb_object_agg(product,jsonb_build_object('issued',issued_at,'activated',activated_at,'kind',kind)) licenses
 from public.desktop_licenses where device_code is not null group by device_code
) d left join public.desktop_license_clients c using(device_code)
 left join public.desktop_license_installations i on i.device_code=d.device_code
 left join public.cloud_stores s on s.store_id=i.store_id and s.installation_id=i.installation_id;
