-- ALTER FUNCTION ... OWNER TO rewrites the old owner's ACL entry to the new owner, so the grant to postgres (the role pg_cron
-- runs as) made in 20261123100000 was lost when the function moved to nl_definer. Only the owner can grant now.
set role nl_definer;
grant execute on function private.send_task_reminders(timestamptz, integer) to postgres;
reset role;
