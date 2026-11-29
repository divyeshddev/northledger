import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Slot, useRouter, useSegments } from 'expo-router';
import * as LocalAuthentication from 'expo-local-authentication';
import { StatusBar } from 'expo-status-bar';
import { configured } from '../src/lib/config';
import { SessionProvider, useSession } from '../src/lib/session-store';
import { Body, Button, Screen } from '../src/ui/kit';

/** Biometric unlock: if the device has biometrics enrolled the app asks before showing data, otherwise it opens normally. */
function useUnlock(active: boolean) {
  const [unlocked, setUnlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  async function attempt() {
    setFailed(false);
    const enrolled =
      (await LocalAuthentication.hasHardwareAsync()) &&
      (await LocalAuthentication.isEnrolledAsync());
    if (!enrolled) return setUnlocked(true);
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock NorthLedger' });
    if (r.success) setUnlocked(true);
    else setFailed(true);
  }
  useEffect(() => {
    if (active && !unlocked) void attempt();
  }, [active]);
  return { unlocked: !active || unlocked, failed, attempt };
}

function Gate() {
  const { ready, session } = useSession();
  const router = useRouter();
  const segments = useSegments();
  const lock = useUnlock(Boolean(session));

  useEffect(() => {
    if (!ready) return;
    const onSignIn = segments[0] === 'sign-in';
    if (!session && !onSignIn) router.replace('/sign-in');
    if (session && onSignIn) router.replace('/');
  }, [ready, session, segments]);

  if (!ready)
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <ActivityIndicator accessibilityLabel="Loading" />
      </View>
    );
  if (session && !lock.unlocked)
    return (
      <Screen>
        <Body>{lock.failed ? 'The app is locked.' : 'Unlocking...'}</Body>
        {lock.failed ? <Button title="Try again" onPress={() => void lock.attempt()} /> : null}
      </Screen>
    );
  return <Slot />;
}

export default function Root() {
  if (!configured)
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
        <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '600' }}>
          This build is not configured
        </Text>
        <Text>
          Set EXPO_PUBLIC_API_URL, EXPO_PUBLIC_SUPABASE_URL and
          EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
        </Text>
      </View>
    );
  return (
    <SessionProvider>
      <StatusBar style="auto" />
      <Gate />
    </SessionProvider>
  );
}
