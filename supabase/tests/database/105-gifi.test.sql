-- GIFI defaults: codes verified against RC4088 Rev.23; system and default-category accounts get a suggested code; the rest stay unmapped.
begin;
select no_plan();
select tests.build_world();
select is((select count(*)::int from ref.gifi_codes where verification_status <> 'verified'), 0, 'every GIFI code on file was checked against the official PDF');
select is((select gifi_code from ledger.accounts where corporation_id = tests.corp('A1') and system_key = 'ar'), '1060', 'accounts receivable maps to 1060');
select is((select gifi_code from ledger.accounts where corporation_id = tests.corp('A1') and system_key = 'gst_collected'), '2680', 'GST/HST collected maps to 2680 (taxes payable)');
select is((select gifi_code from ledger.accounts where corporation_id = tests.corp('A1') and name = 'Business meals'), '8523', 'a default meals category account maps to 8523');
select is((select gifi_code from ledger.accounts where corporation_id = tests.corp('A1') and system_key = 'bad_debt'), null, 'an account with no confirmed code stays unmapped');
select is((select gifi_code from ledger.accounts where corporation_id = tests.corp('A1') and system_key = 'share_capital'), null, 'an ambiguous account (share capital) stays unmapped');
select is((select count(*)::int from ledger.accounts a where a.gifi_code is not null and not exists (select 1 from ref.gifi_codes g where g.code = a.gifi_code)), 0, 'no account carries a code that is not on file');
select * from finish();
rollback;
