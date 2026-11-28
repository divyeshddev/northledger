import { Linking, ScrollView } from 'react-native';
import { Body, Button, Choices, H, Screen } from '../../src/ui/kit';
import { config } from '../../src/lib/config';
import { encryptedStore } from '../../src/lib/encrypted-store';
import { queue } from '../../src/lib/queue-instance';
import { auth } from '../../src/lib/session';
import { useSession } from '../../src/lib/session-store';
import { useQueue } from '../../src/lib/use-queue';

export default function Home() {
  const { session, corporations, corporationId, setCorporationId } = useSession();
  const { items, sync } = useQueue();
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
