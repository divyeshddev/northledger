import { useState } from 'react';
import { Body, Button, Field, H, Screen } from '../src/ui/kit';
import { auth } from '../src/lib/session';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError('');
    const { error: e } = await auth.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    // the same message for every failure: it must not reveal which part was wrong
    if (e) setError('That email and password did not work. Check them and try again.');
  }

  return (
    <Screen>
      <H>Sign in to NorthLedger</H>
      <Body muted>Use the account you use on the web. New accounts are created on the web.</Body>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        error={error}
      />
      <Button
        title={busy ? 'Signing in...' : 'Sign in'}
        onPress={() => void submit()}
        disabled={busy || !email || !password}
      />
    </Screen>
  );
}
