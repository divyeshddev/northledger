'use client';

import * as React from 'react';
import {
  manageableRoles,
  removableRoles,
  roleHas,
  type MemberRole,
} from '@northledger/domain/permissions';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input, inputClasses } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch, ApiRequestError } from '@/lib/api-fetch';
import { cn } from '@/lib/utils';
import { useAppContext } from '../../app-context';

interface Member {
  userId: string;
  role: MemberRole;
  corporationScope: 'all' | 'selected';
  fullName: string;
  email: string | null;
  corporationIds: string[];
}
interface Invitation {
  id: string;
  email: string;
  role: MemberRole;
  corporation_scope: string;
  status: string;
  expires_at: string;
}

const LABEL: Record<MemberRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  bookkeeper: 'Bookkeeper',
  accountant: 'Accountant',
  viewer: 'Viewer',
};

export function TeamManager() {
  const { me, selectedWorkspaceId } = useAppContext();
  const workspace = me.workspaces.find((w) => w.id === selectedWorkspaceId)!;
  const corporations = me.corporations.filter((c) => c.workspaceId === workspace.id);
  const myRole = workspace.role;
  const canInvite = roleHas(myRole, 'member.manage') || roleHas(myRole, 'member.manage_limited');

  const [members, setMembers] = React.useState<Member[] | null>(null);
  const [invitations, setInvitations] = React.useState<Invitation[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [link, setLink] = React.useState<string | null>(null);
  const [scope, setScope] = React.useState<'all' | 'selected'>('all');

  // Data is fetched in an effect keyed on `version`; actions bump it to reload (no setState runs synchronously in the effect).
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [m, i] = await Promise.all([
          apiFetch<{ items: Member[] }>('GET', `/workspaces/${workspace.id}/members`),
          apiFetch<{ items: Invitation[] }>('GET', `/workspaces/${workspace.id}/invitations`),
        ]);
        if (cancelled) return;
        setMembers(m.items);
        setInvitations(
          i.items.filter((x) => x.status === 'pending' && new Date(x.expires_at) > new Date()),
        );
      } catch (e) {
        if (!cancelled)
          setError(e instanceof ApiRequestError ? e.message : 'Could not load the team.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [workspace.id, version]);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      setVersion((v) => v + 1);
    } catch (e) {
      setError(
        e instanceof ApiRequestError ? e.message : 'Something went wrong. Please try again.',
      );
    }
  }

  async function onInvite(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const chosen = f.getAll('corporationIds').map(String);
    setLink(null);
    await run(async () => {
      const r = await apiFetch<{ token: string }>(
        'POST',
        `/workspaces/${workspace.id}/invitations`,
        {
          email: String(f.get('email')),
          role: String(f.get('role')),
          corporationScope: scope,
          ...(scope === 'selected' ? { corporationIds: chosen } : {}),
        },
      );
      setLink(`${window.location.origin}/invite/accept?token=${r.token}`);
      (e.target as HTMLFormElement).reset();
    });
  }

  const inviteRoles = manageableRoles(myRole);
  const removable = removableRoles(myRole);

  return (
    <div className="flex flex-col gap-8">
      {error ? (
        <Alert tone="negative" role="alert">
          {error}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Members of “{workspace.name}”</CardTitle>
          <CardDescription>Your role: {LABEL[myRole]}.</CardDescription>
        </CardHeader>
        <CardContent>
          {members === null ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (
            <Table label="Members of this workspace">
              <TableHeader>
                <TableRow>
                  <TableHead>Person</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Access</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => {
                  const isMe = m.userId === me.user.id;
                  const canChange = !isMe && manageableRoles(myRole).includes(m.role);
                  return (
                    <TableRow key={m.userId}>
                      <TableCell>
                        <div className="font-medium">{m.fullName || m.email || 'Member'}</div>
                        <div className="text-xs text-muted-foreground">{m.email}</div>
                      </TableCell>
                      <TableCell>
                        {canChange ? (
                          <select
                            aria-label={`Role of ${m.fullName || m.email}`}
                            value={m.role}
                            className={cn(inputClasses, 'h-9 w-auto')}
                            onChange={(e) =>
                              run(() =>
                                apiFetch(
                                  'PATCH',
                                  `/workspaces/${workspace.id}/members/${m.userId}`,
                                  { role: e.target.value },
                                ),
                              )
                            }
                          >
                            {[m.role, ...inviteRoles.filter((r) => r !== m.role)].map((r) => (
                              <option key={r} value={r}>
                                {LABEL[r]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <StatusBadge tone="neutral">{LABEL[m.role]}</StatusBadge>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {m.corporationScope === 'all'
                          ? 'All corporations'
                          : `${m.corporationIds.length} selected`}
                      </TableCell>
                      <TableCell className="text-right">
                        {!isMe && removable.includes(m.role) ? (
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Remove ${m.fullName || m.email} from this workspace? They lose access immediately.`,
                                )
                              )
                                void run(() =>
                                  apiFetch(
                                    'DELETE',
                                    `/workspaces/${workspace.id}/members/${m.userId}`,
                                  ),
                                );
                            }}
                          >
                            Remove
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {canInvite ? (
        <Card>
          <CardHeader>
            <CardTitle>Invite someone</CardTitle>
            <CardDescription>
              Invitations expire after 7 days. The person must sign in with a verified email address
              that matches the invitation. Email delivery is not built yet: you will get a link to
              send them yourself.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onInvite} className="flex max-w-lg flex-col gap-4">
              <Field id="inviteEmail" label="Email address">
                {(c) => <Input {...c} name="email" type="email" required autoComplete="off" />}
              </Field>
              <Field id="inviteRole" label="Role">
                {(c) => (
                  <select
                    {...c}
                    name="role"
                    className={cn(inputClasses)}
                    defaultValue={inviteRoles.includes('viewer') ? 'viewer' : inviteRoles[0]}
                  >
                    {inviteRoles.map((r) => (
                      <option key={r} value={r}>
                        {LABEL[r]}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <fieldset className="flex flex-col gap-2">
                <legend className="text-sm font-medium">Corporations</legend>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="scope"
                    checked={scope === 'all'}
                    onChange={() => setScope('all')}
                  />{' '}
                  All corporations in this workspace
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="scope"
                    checked={scope === 'selected'}
                    onChange={() => setScope('selected')}
                  />{' '}
                  Only selected corporations
                </label>
                {scope === 'selected'
                  ? corporations.map((c) => (
                      <label key={c.id} className="ml-6 flex items-center gap-2 text-sm">
                        <input type="checkbox" name="corporationIds" value={c.id} />{' '}
                        {c.operatingName ?? c.legalName}
                      </label>
                    ))
                  : null}
              </fieldset>
              <div>
                <Button type="submit">Create invitation</Button>
              </div>
            </form>
            {link ? (
              <Alert tone="info" role="status" className="mt-4">
                <span className="block font-medium">
                  Send this link to the invited person. It is shown once.
                </span>
                <code className="block break-all text-xs">{link}</code>
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Pending invitations</CardTitle>
        </CardHeader>
        <CardContent>
          {invitations.length === 0 ? (
            <p className="text-sm text-muted-foreground">No pending invitations.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {invitations.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 text-sm">
                  <span>
                    {i.email} · {LABEL[i.role]} · expires{' '}
                    {new Date(i.expires_at).toLocaleDateString('en-CA')}
                  </span>
                  {removable.includes(i.role) ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        run(() =>
                          apiFetch('DELETE', `/workspaces/${workspace.id}/invitations/${i.id}`),
                        )
                      }
                    >
                      Revoke
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
