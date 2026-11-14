-- Phase 2a, owner decision 2026-11-14 (MFA gate), ninth migration (migrations 1-8 are immutable after the owner gate).
--
-- Problem (Fable Review 8, SECURITY-LIMITATIONS 17): `transfer_ownership` and `close_workspace` required an aal2 session, but a
-- password-only session could enrol a NEW authenticator and pass the check at once. "Enrolled before this session" does not
-- help (sign out, sign in again, now it is older). Rule built instead:
--
--     aal2 session  AND  the account has at least one verified factor  AND  NO verified factor first verified < 24 hours ago.
--
-- "No verified factor younger than 24 h" (not "some factor older than 24 h") so a second factor added beside the owner's old one
-- also starts the clock. The age is the FIRST SUCCESSFUL VERIFICATION (min(auth.mfa_challenges.verified_at)): `created_at`
-- is set when enrolment starts (an attacker could enrol early and verify late) and `updated_at` moves on every challenge.
-- Verified by probe on the local stack: an aal1 session cannot unenrol a verified factor ("AAL2 required to unenroll").
-- What this does NOT do: a thief with the password can still enrol and wait a day; the delay only helps because Supabase Auth
-- emails the account holder when a factor is enrolled (config.toml [auth.email.notification.mfa_factor_enrolled], proven in
-- tests/integration). The 24 hours is a policy value the owner can change by replacing this function.

-- Single-purpose reader of auth.* (nl_definer has no USAGE on schema auth), owned by postgres like private.verified_email_of.
create function private.mfa_factor_state(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified') then 'none'
    when exists (
      select 1 from auth.mfa_factors f
      where f.user_id = p_user and f.status = 'verified'
        -- no recorded successful verification counts as "just now": the conservative reading
        and coalesce((select min(c.verified_at) from auth.mfa_challenges c where c.factor_id = f.id), now())
            > now() - interval '24 hours'
    ) then 'recent'
    else 'ok'
  end
$$;
grant execute on function private.mfa_factor_state(uuid) to nl_definer;

create or replace function private.require_aal2() returns void
language plpgsql stable set search_path = '' as $$
declare v_state text := private.mfa_factor_state(private.current_user_id());
begin
  if coalesce(private.jwt_claim('aal'), 'aal1') <> 'aal2' then
    if v_state = 'none' then
      raise exception 'This needs multi-factor sign-in. Set up an authenticator app under Settings, Security, then wait 24 hours before using it for this.'
        using errcode = 'NL001';
    end if;
    raise exception 'Confirm with your authenticator app (multi-factor sign-in) to do this.' using errcode = 'NL001';
  end if;
  if v_state = 'none' then
    raise exception 'This needs an authenticator app that has been set up for at least 24 hours.' using errcode = 'NL001';
  end if;
  if v_state = 'recent' then
    raise exception 'For your security, this is available 24 hours after an authenticator app is added to your account. Try again later.'
      using errcode = 'NL003';
  end if;
end $$;
