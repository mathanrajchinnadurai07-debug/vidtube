-- ============================================================================
-- Phase 1 Gate Proof: Automated RLS & Privilege-Escalation Negative Tests
-- Runs inside a rolled-back transaction so no test data persists.
-- ============================================================================
begin;

-- Seed 3 test users as postgres/service_role
insert into public.users (id, email, display_name, role, status)
values
  ('rls_test_alice', 'alice@rls-test.local', 'Alice', 'viewer', 'active'),
  ('rls_test_bob',   'bob@rls-test.local',   'Bob',   'creator', 'active'),
  ('rls_test_banned','banned@rls-test.local','Banned','viewer', 'banned');

insert into public.channels (owner_id, handle, name)
values ('rls_test_bob', 'rls_test_bob_ch', 'Bob Channel');

-- Test 1: Anon cannot read any private user rows
set local role anon;
select set_config('request.jwt.claims', '{}', true);
do $$
declare v_cnt int;
begin
  select count(*) into v_cnt from public.users;
  if v_cnt <> 0 then
    raise exception 'FAIL Test 1: anon read % rows from public.users', v_cnt;
  end if;
end $$;

-- Test 2: Alice (authenticated) can read ONLY her own row, NOT Bob's
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"rls_test_alice","role":"authenticated"}', true);
do $$
declare v_cnt int; v_bob int;
begin
  select count(*) into v_cnt from public.users;
  select count(*) into v_bob from public.users where id = 'rls_test_bob';
  if v_cnt <> 1 or v_bob <> 0 then
    raise exception 'FAIL Test 2: Alice saw total=% bob=%', v_cnt, v_bob;
  end if;
end $$;

-- Test 3: Alice CANNOT update Bob's user row
do $$
declare v_updated int;
begin
  update public.users set display_name = 'Hacked' where id = 'rls_test_bob';
  get diagnostics v_updated = row_count;
  if v_updated <> 0 then
    raise exception 'FAIL Test 3: Alice updated % rows belonging to Bob', v_updated;
  end if;
end $$;

-- Test 4: Alice CANNOT escalate her own role to admin
do $$
begin
  update public.users set role = 'admin' where id = 'rls_test_alice';
  raise exception 'FAIL Test 4: Alice was able to escalate role to admin!';
exception
  when insufficient_privilege then
    -- Expected 42501
    null;
end $$;

-- Test 5: Alice CANNOT update Bob's channel
do $$
declare v_updated int;
begin
  update public.channels set name = 'Hijacked' where owner_id = 'rls_test_bob';
  get diagnostics v_updated = row_count;
  if v_updated <> 0 then
    raise exception 'FAIL Test 5: Alice modified Bob channel!';
  end if;
end $$;

-- Test 6: Banned user CANNOT update their own profile or create a channel
select set_config('request.jwt.claims', '{"sub":"rls_test_banned","role":"authenticated"}', true);
do $$
declare v_updated int;
begin
  update public.users set display_name = 'Still Here' where id = 'rls_test_banned';
  get diagnostics v_updated = row_count;
  if v_updated <> 0 then
    raise exception 'FAIL Test 6a: Banned user updated own profile!';
  end if;
end $$;

do $$
begin
  insert into public.channels (owner_id, handle, name)
  values ('rls_test_banned', 'banned_ch', 'Banned Channel');
  raise exception 'FAIL Test 6b: Banned user created a channel!';
exception
  when insufficient_privilege then
    null;
end $$;

-- Test 7: Alice CAN update her own preferences (theme, locale, low_data_mode)
select set_config('request.jwt.claims', '{"sub":"rls_test_alice","role":"authenticated"}', true);
do $$
declare v_locale text;
begin
  update public.users set locale = 'ta', theme = 'dark', low_data_mode = true where id = 'rls_test_alice';
  select locale into v_locale from public.users where id = 'rls_test_alice';
  if v_locale <> 'ta' then
    raise exception 'FAIL Test 7: Alice could not update own locale';
  end if;
end $$;

reset role;
rollback;
select 'ALL_PHASE1_RLS_TESTS_PASSED' as result;
