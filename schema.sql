-- VA-works 用テーブル定義
-- Supabase の SQL Editor に貼り付けて、1回だけ実行してください。

-- ① 機材マスタ(だれでも閲覧可能。登録はログインユーザー、編集・削除は登録者のみ)
create table if not exists public.equipment (
  id            uuid primary key default gen_random_uuid(),
  category      text not null,
  name          text not null,
  maker         text,
  rated_voltage numeric,
  rated_current numeric,
  power_w       numeric,
  ports         jsonb not null default '[]'::jsonb,
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now()
);

alter table public.equipment enable row level security;

drop policy if exists "equipment_select_all" on public.equipment;
create policy "equipment_select_all" on public.equipment
  for select using (true);

drop policy if exists "equipment_insert_auth" on public.equipment;
create policy "equipment_insert_auth" on public.equipment
  for insert to authenticated with check (created_by = auth.uid());

drop policy if exists "equipment_update_owner" on public.equipment;
create policy "equipment_update_owner" on public.equipment
  for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());

drop policy if exists "equipment_delete_owner" on public.equipment;
create policy "equipment_delete_owner" on public.equipment
  for delete to authenticated using (created_by = auth.uid());

-- ② プロジェクト(ユーザーごとに個別保存)
create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  event_name  text not null default '',
  author      text not null default '',
  version     integer not null default 1,
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.projects enable row level security;

drop policy if exists "projects_owner_all" on public.projects;
create policy "projects_owner_all" on public.projects
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ③ バージョン履歴(保存のたびに1行追加)
create table if not exists public.project_versions (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects(id) on delete cascade,
  version     integer not null,
  event_name  text not null default '',
  author      text not null default '',
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  unique (project_id, version)
);

alter table public.project_versions enable row level security;

drop policy if exists "versions_owner_all" on public.project_versions;
create policy "versions_owner_all" on public.project_versions
  for all to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));

-- ④ 追加された選択肢(INPUT/OUTPUT・種別・コネクター種類・カテゴリー)。だれでも閲覧、ログインユーザーが追加
create table if not exists public.custom_options (
  id uuid primary key default gen_random_uuid(),
  field text not null check (field in ('io','kind','type','category')),
  value text not null check (char_length(value) between 1 and 40),
  dir text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (field, value)
);
alter table public.custom_options enable row level security;
drop policy if exists "custom_options_select_all" on public.custom_options;
create policy "custom_options_select_all" on public.custom_options for select using (true);
drop policy if exists "custom_options_insert_auth" on public.custom_options;
create policy "custom_options_insert_auth" on public.custom_options for insert to authenticated with check (created_by = auth.uid());
revoke all on public.custom_options from anon, authenticated;
grant select on public.custom_options to anon, authenticated;
grant insert on public.custom_options to authenticated;

-- ⑤ ユーザー名の表(ログイン時にユーザー名から内部メールを引く。ユーザー名の変更に使う)
create table if not exists public.usernames (
  username text primary key check (username ~ '^[a-z0-9_-]{3,20}$'),
  display text not null,
  email text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists usernames_user_id_idx on public.usernames(user_id);
alter table public.usernames enable row level security;
drop policy if exists "usernames_select_all" on public.usernames;
create policy "usernames_select_all" on public.usernames for select using (true);
drop policy if exists "usernames_insert_own" on public.usernames;
create policy "usernames_insert_own" on public.usernames for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "usernames_update_own" on public.usernames;
create policy "usernames_update_own" on public.usernames for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.usernames from anon, authenticated;
grant select on public.usernames to anon, authenticated;
grant insert, update on public.usernames to authenticated;

-- ⑥ 保存時のメモ(30字まで)
alter table public.project_versions add column if not exists note text not null default '' check (char_length(note) <= 30);

-- ⑦ アカウントごとの設定(保存設定・出力形式・出力先・言語)
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_settings enable row level security;
drop policy if exists "user_settings_select_own" on public.user_settings;
create policy "user_settings_select_own" on public.user_settings for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "user_settings_insert_own" on public.user_settings;
create policy "user_settings_insert_own" on public.user_settings for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "user_settings_update_own" on public.user_settings;
create policy "user_settings_update_own" on public.user_settings for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.user_settings from anon, authenticated;
grant select, insert, update on public.user_settings to authenticated;

-- ⑧ 負荷テストで見つかった指摘への対応(RLS の auth.uid() を (select auth.uid()) に、外部キーに索引)
create index if not exists custom_options_created_by_idx on public.custom_options (created_by);
create index if not exists equipment_created_by_idx on public.equipment (created_by);
create index if not exists projects_user_id_idx on public.projects (user_id);
-- ※ 既存の各ポリシーは auth.uid() を (select auth.uid()) に書き換え済み(本番に適用済み)

-- ⑨ カテゴリー(管理者だけが名前の変更・大枠の移動・削除ができる。追加はログインユーザー)
-- 本番に適用済み(migration: categories_table_admin_editable)。最初のカテゴリーも categories に入っている。
-- ・public.categories(name, grp = Visual/Audio, sort, aliases = 変更前の名前の一覧)
-- ・public.admin_rename_category(old_name, new_name): 名前を変え、equipment.category も書き換える(管理者のみ)
-- ・public.admin_delete_category(cat_name): 使っている機材があれば削除しない(管理者のみ)

-- ⑩ お問い合わせ(アプリの「設定」→「お問い合わせ」と紹介サイトのフォーム)
-- 本番に適用済み。送信(insert)だけを許可し、内容は Supabase の Table Editor で確認する。
create table if not exists public.contact_messages (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  username text not null check (char_length(btrim(username)) between 1 and 50),
  message text not null check (char_length(btrim(message)) between 1 and 2000)
);
alter table public.contact_messages enable row level security;
drop policy if exists "contact_messages_insert" on public.contact_messages;
create policy "contact_messages_insert" on public.contact_messages for insert to anon, authenticated with check (true);
revoke all on public.contact_messages from anon, authenticated;
grant insert (username, message) on public.contact_messages to anon, authenticated;
-- Discord への通知: Webhook の URL は秘密なので、ここには書かず Supabase の Vault に
-- discord_contact_webhook という名前で保存する。通知の関数 public.notify_contact_message() と
-- トリガー contact_messages_notify は本番に適用済み(migration: notify_discord_on_contact_message)。

-- ⑪ アプリ内マニュアル。読むのはだれでも可。アプリからの書き換えは不可(SQL でだけ更新する)
create table if not exists public.manual (
  id int primary key default 1 check (id = 1),
  html text not null,
  updated_at timestamptz not null default now()
);
alter table public.manual enable row level security;
drop policy if exists "manual_read" on public.manual;
create policy "manual_read" on public.manual for select using (true);
grant select on public.manual to anon, authenticated;
