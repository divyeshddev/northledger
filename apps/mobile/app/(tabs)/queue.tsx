import { ScrollView, View } from 'react-native';
import { Body, Button, H, Screen } from '../../src/ui/kit';
import { queue } from '../../src/lib/queue-instance';
import { useQueue } from '../../src/lib/use-queue';

const label = (kind: string) =>
  kind === 'expense' ? 'Expense' : kind === 'mileage' ? 'Trip' : 'Time entry';

export default function Queue() {
  const { items, refresh, sync } = useQueue();
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ gap: 12 }}>
        <H>To send</H>
        {items.length === 0 ? <Body>Nothing is waiting.</Body> : null}
        {items.map((i) => (
          <View key={i.id} style={{ gap: 6 }}>
            <Body>
              {label(i.work.kind)} from {i.createdAt.slice(0, 10)}
              {i.status === 'pending'
                ? ': waiting to send'
                : i.status === 'conflict'
                  ? ': not accepted'
                  : ': needs a fix'}
            </Body>
            {i.message ? <Body muted>{i.message}</Body> : null}
            {i.status !== 'pending' ? (
              <Button
                title="Try again"
                tone="secondary"
                onPress={() => void queue.retry(i.id).then(sync)}
              />
            ) : null}
            <Button
              title="Discard"
              tone="secondary"
              onPress={() => void queue.discard(i.id).then(refresh)}
            />
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}
