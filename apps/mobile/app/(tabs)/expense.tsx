import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { expenseSchema } from '@northledger/validation';
import { Body, Button, Choices, Field, H, Screen } from '../../src/ui/kit';
import { queue } from '../../src/lib/queue-instance';
import { loadRefData, type RefData } from '../../src/lib/refdata';
import { useSession } from '../../src/lib/session-store';
import type { QueuedWork } from '../../src/queue/types';

const today = () => new Date().toISOString().slice(0, 10);
type Receipt = NonNullable<Extract<QueuedWork, { kind: 'expense' }>['receipt']>;

export default function Expense() {
  const { corporationId } = useSession();
  const [ref, setRef] = useState<RefData>({
    categories: [],
    bankAccounts: [],
    contracts: [],
    vehicles: [],
  });
  const [categoryId, setCategoryId] = useState('');
  const [bankId, setBankId] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [tax, setTax] = useState('0.00');
  const [date, setDate] = useState(today());
  const [receipt, setReceipt] = useState<Receipt | undefined>();
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (corporationId)
      void loadRefData(corporationId)
        .then(setRef)
        .catch(() => undefined);
  }, [corporationId]);

  async function capture() {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted)
      return setError(
        'Camera access is off. You can turn it on in Settings, or choose a photo instead.',
      );
    const r = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      allowsEditing: true,
    });
    keep(r);
  }
  async function choose() {
    keep(
      await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
        allowsEditing: true,
      }),
    );
  }
  function keep(r: ImagePicker.ImagePickerResult) {
    const a = r.canceled ? undefined : r.assets[0];
    if (!a) return;
    const png = a.mimeType === 'image/png';
    setReceipt({
      uri: a.uri,
      fileName: a.fileName ?? `receipt.${png ? 'png' : 'jpg'}`,
      contentType: png ? 'image/png' : 'image/jpeg',
      fileSize: a.fileSize ?? 1,
    });
    setError('');
  }

  async function save() {
    setSaved(false);
    const parsed = expenseSchema.safeParse({
      expenseDate: date,
      description,
      categoryId,
      amountBeforeTax: amount,
      taxAmount: tax,
      taxCode: Number(tax) > 0 ? 'gst_hst' : 'none',
      paidByType: 'bank_account',
      paidByBankAccountId: bankId,
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the details.');
    if (!corporationId) return setError('Choose a corporation on Home first.');
    setError('');
    await queue.add(corporationId, { kind: 'expense', body: parsed.data, receipt });
    void queue.sync().catch(() => undefined);
    setDescription('');
    setAmount('');
    setTax('0.00');
    setReceipt(undefined);
    setSaved(true);
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
        <H>Add expense</H>
        <Button
          title={receipt ? 'Retake receipt photo' : 'Photograph receipt'}
          tone="secondary"
          onPress={() => void capture()}
        />
        <Button title="Choose a photo instead" tone="secondary" onPress={() => void choose()} />
        {receipt ? <Body muted>Receipt attached: {receipt.fileName}</Body> : null}
        <Field label="Description" value={description} onChangeText={setDescription} />
        <Field
          label="Amount before tax"
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
        />
        <Field label="GST/HST" value={tax} onChangeText={setTax} keyboardType="decimal-pad" />
        <Field
          label="Date (YYYY-MM-DD)"
          value={date}
          onChangeText={setDate}
          autoCapitalize="none"
        />
        <Choices
          label="Category"
          options={ref.categories}
          value={categoryId}
          onChange={setCategoryId}
        />
        <Choices label="Paid from" options={ref.bankAccounts} value={bankId} onChange={setBankId} />
        {error ? <Body>{error}</Body> : null}
        <Button title="Save as draft" onPress={() => void save()} />
        {saved ? (
          <Body>Saved as a draft. It will send as soon as there is a connection.</Body>
        ) : null}
        <Body muted>
          The category is a label, not a tax ruling. Review it on the web before posting.
        </Body>
      </ScrollView>
    </Screen>
  );
}
