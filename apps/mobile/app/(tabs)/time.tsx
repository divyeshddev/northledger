import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { createTimeEntrySchema } from '@northledger/validation';
import { Body, Button, Choices, Field, H, Screen } from '../../src/ui/kit';
import { queue } from '../../src/lib/queue-instance';
import { loadRefData, type Choice } from '../../src/lib/refdata';
import { useSession } from '../../src/lib/session-store';

const today = () => new Date().toISOString().slice(0, 10);

export default function Time() {
  const { corporationId } = useSession();
  const [contracts, setContracts] = useState<Choice[]>([]);
  const [contractId, setContractId] = useState('');
  const [date, setDate] = useState(today());
  const [quantity, setQuantity] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (corporationId)
      void loadRefData(corporationId)
        .then((d) => setContracts(d.contracts))
        .catch(() => undefined);
  }, [corporationId]);

  async function save() {
    setSaved(false);
    const parsed = createTimeEntrySchema.safeParse({
      contractId,
      date,
      quantity,
      unit: 'hours',
      billable: true,
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the details.');
    if (!corporationId) return setError('Choose a corporation on Home first.');
    setError('');
    await queue.add(corporationId, { kind: 'time_entry', body: parsed.data });
    void queue.sync().catch(() => undefined);
    setQuantity('');
    setSaved(true);
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
        <H>Add time</H>
        <Choices label="Contract" options={contracts} value={contractId} onChange={setContractId} />
        <Field
          label="Date (YYYY-MM-DD)"
          value={date}
          onChangeText={setDate}
          autoCapitalize="none"
        />
        <Field
          label="Hours"
          value={quantity}
          onChangeText={setQuantity}
          keyboardType="decimal-pad"
          error={error}
        />
        <Button title="Save" onPress={() => void save()} />
        {saved ? <Body>Saved. It will send as soon as there is a connection.</Body> : null}
      </ScrollView>
    </Screen>
  );
}
