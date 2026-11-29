import { useColorScheme } from 'react-native';
import { darkColors, lightColors } from '@northledger/design-tokens';

/** The shared design tokens (hex values), light and dark, resolved from the device setting. */
export function useTheme() {
  return useColorScheme() === 'dark' ? darkColors : lightColors;
}
