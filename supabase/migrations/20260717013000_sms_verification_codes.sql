-- 短信验证码表：自建阿里云短信通道使用，仅 service_role 可访问
create table if not exists public.sms_verification_codes (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_sms_codes_phone_created
  on public.sms_verification_codes (phone, created_at desc);

-- 安全：撤销 anon/authenticated 的所有权限，仅保留 service_role
revoke all on public.sms_verification_codes from anon, authenticated;
grant all on public.sms_verification_codes to service_role;

-- 开启 RLS 作为双保险（service_role 绕过 RLS）
alter table public.sms_verification_codes enable row level security;

drop policy if exists "service_role_only_sms_codes" on public.sms_verification_codes;
create policy "service_role_only_sms_codes"
  on public.sms_verification_codes
  for all to service_role
  using (true) with check (true);
