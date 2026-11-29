import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { buildMileage } from '../../src/forms/build';
import { Body, Button, Choices, Field, H, Screen } from '../../src/ui/kit';
import { queue } from '../../src/lib/queue-instance';
import { loadRefData, type Choice } from '../../src/lib/refdata';
import { useSession } from '../../src/lib/session-store';

const today = () => new Date().toISOString().slice(0, 10);

/** Manual trip entry. GPS tracking is not built yet: the app never asks for location. */
export default function Trip() {
  const { corporationId } = useSession();
  const [vehicles, setVehicles] = useState<Choice[]>([]);
  const [vehicleId, setVehicleId] = useState('');
  const [date, setDate] = useState(today());
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [business, setBusiness] = useState('');
  const [purpose, setPurpose] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (corporationId)
      void loadRefData(corporationId)
        .then((d) => setVehicles(d.vehicles))
        .catch(() => undefined);
  }, [corporationId]);

  async function save() {
    setSaved(false);
    const built = buildMileage({ vehicleId, date, start, end, business, purpose });
    if (!built.ok) return setError(built.message);
    if (!corporationId) return setError('Choose a corporation on Home first.');
    setError('');
    await queue.add(corporationId, { kind: 'mileage', body: built.body });
    void queue.sync().catch(() => undefined);
    setStart('');
    setEnd('');
    setBusiness('');
    setPurpose('');
    setSaved(true);
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
        <H>Add a trip</H>
        <Choices label="Vehicle" options={vehicles} value={vehicleId} onChange={setVehicleId} />
        <Field
          label="Date (YYYY-MM-DD)"
          value={date}
          onChangeText={setDate}
          autoCapitalize="none"
        />
        <Field
          label="Odometer at start (km)"
          value={start}
          onChangeText={setStart}
          keyboardType="decimal-pad"
        />
        <Field
          label="Odometer at end (km)"
          value={end}
          onChangeText={setEnd}
          keyboardType="decimal-pad"
        />
        <Field
          label="Business kilometres"
          value={business}
          onChangeText={setBusiness}
          keyboardType="decimal-pad"
        />
        <Field label="Business purpose" value={purpose} onChangeText={setPurpose} error={error} />
        <Button title="Save trip" onPress={() => void save()} />
        {saved ? <Body>Saved. It will send as soon as there is a connection.</Body> : null}
      </ScrollView>
    </Screen>
  );
}
