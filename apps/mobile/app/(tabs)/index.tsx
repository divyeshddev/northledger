import { Linking, ScrollView } from 'react-native';
import { Body, Button, Choices, H, Screen } from '../../src/ui/kit';
import { config } from '../../src/lib/config';
import { encryptedStore } from '../../src/lib/encrypted-store';
import { queue } from '../../src/lib/queue-instance';
import { auth } from '../../src/lib/session';
import { useSession } from '../../src/lib/session-store';
import { useDashboard } from '../../src/lib/use-dashboard';
import { useQueue } from '../../src/lib/use-queue';

export default function Home() {
  const { session, corporations, corporationId, setCorporationId } = useSession();
  const { items, sync } = useQueue();
  const dash = useDashboard(corporationId);
  const waiting = items.filter((i) => i.status === 'pending').length;
  const blocked = items.length - waiting;

  async function signOut() {
    await queue.clear();
    await auth.auth.signOut();
    await encryptedStore.wipe(); // local data and the key are gone
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ gap: 12 }}>
        <H>Home</H>
        <Body muted>Signed in as {session?.user.email}</Body>
        <Choices
          label="Corporation"
          options={corporations.map((c) => ({ id: c.id, label: c.legalName }))}
          value={corporationId ?? ''}
          onChange={setCorporationId}
        />
        <H>This calendar year</H>
        {dash.data ? (
          <>
            <Body>Revenue: ${dash.data.revenue}</Body>
            <Body>Expenses: ${dash.data.expenses}</Body>
            <Body>Net income: ${dash.data.netIncome}</Body>
            <Body>
              Owed to you: ${dash.data.receivables} (overdue ${dash.data.overdueReceivables})
            </Body>
            <Body muted>
              Per the books, from posted entries only. Not a bank statement, not a tax figure.
            </Body>
            {dash.data.insights.map((i) => (
              <Body key={i.key}>{i.message}</Body>
            ))}
          </>
        ) : (
          <Body muted>
            {dash.offline ? 'Connect to the internet to see your numbers.' : 'Loading...'}
          </Body>
        )}
        <Body>
          {items.length === 0
            ? 'Everything you captured has been sent.'
            : `${waiting} waiting to send${blocked ? `, ${blocked} need your attention` : ''}.`}
        </Body>
        <Button title="Send now" tone="secondary" onPress={() => void sync()} />
        <Body muted>
          Expenses and time you capture are saved as drafts. Review and post them on the web.
        </Body>
        <Button
          title="Delete my account (opens the website)"
          tone="secondary"
          onPress={() =>
            void Linking.openURL(`${config.apiUrl.replace(/\/$/, '')}/settings/security`)
          }
        />
        <Button title="Sign out" tone="secondary" onPress={() => void signOut()} />
      </ScrollView>
    </Screen>
  );
}
