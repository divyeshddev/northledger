import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as aesjs from 'aes-js';

/**
 * Local data encrypted at rest (Supabase's documented pattern): the 256-bit AES key lives in the device keychain/keystore
 * (expo-secure-store, never leaves the device), the encrypted value lives in AsyncStorage. Wiping the key makes every stored
 * value unreadable, which is what sign-out does.
 */
const KEY_NAME = 'nl.storage.key';

async function key(): Promise<Uint8Array> {
  const existing = await SecureStore.getItemAsync(KEY_NAME);
  if (existing) return aesjs.utils.hex.toBytes(existing);
  const fresh = Crypto.getRandomBytes(32);
  await SecureStore.setItemAsync(KEY_NAME, aesjs.utils.hex.fromBytes(fresh), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return fresh;
}

async function cipher(): Promise<aesjs.ModeOfOperation.ModeOfOperationCTR> {
  return new aesjs.ModeOfOperation.ctr(await key(), new aesjs.Counter(1));
}

export const encryptedStore = {
  async getItem(name: string): Promise<string | null> {
    const stored = await AsyncStorage.getItem(name);
    if (!stored) return null;
    try {
      return aesjs.utils.utf8.fromBytes((await cipher()).decrypt(aesjs.utils.hex.toBytes(stored)));
    } catch {
      return null; // unreadable (key was wiped): treat as empty
    }
  },
  async setItem(name: string, value: string): Promise<void> {
    const bytes = (await cipher()).encrypt(aesjs.utils.utf8.toBytes(value));
    await AsyncStorage.setItem(name, aesjs.utils.hex.fromBytes(bytes));
  },
  async removeItem(name: string): Promise<void> {
    await AsyncStorage.removeItem(name);
  },
  /** Sign-out: delete the key and every stored value. */
  async wipe(): Promise<void> {
    await AsyncStorage.clear();
    await SecureStore.deleteItemAsync(KEY_NAME);
  },
};
