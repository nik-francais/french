-- ============================================================================
-- Boîte à Mots: «Приховати слово» (учень прибирає слово з навчання, не видаляючи його)
-- Безпечна: нічого не видаляє, можна запускати повторно.
-- Де запускати: Supabase → SQL Editor → New query → вставити → Run.
-- ============================================================================
alter table public.cards
  add column if not exists hidden boolean not null default false;

-- Перевірка: має показати колонку hidden (boolean, default false)
select column_name, data_type, column_default
  from information_schema.columns
 where table_schema = 'public' and table_name = 'cards' and column_name = 'hidden';
