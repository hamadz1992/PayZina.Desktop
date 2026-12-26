-- Roll back only the AI provider control-center tables.
-- Existing manager reports, sync tasks, store data, and agent reports are untouched.
drop table if exists public.ai_provider_usage_events;
drop table if exists public.ai_agent_provider_settings;
drop table if exists public.ai_provider_credentials;
