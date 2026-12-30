alter table public.desktop_licenses
  drop constraint desktop_licenses_device_code_key,
  add column product text not null check (product in ('desktop','phone','backup')),
  add constraint desktop_license_per_feature unique (device_code,product);
