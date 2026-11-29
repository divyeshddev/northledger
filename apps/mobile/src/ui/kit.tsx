import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from './theme';

export function Screen({ children }: { children: ReactNode }) {
  const c = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: c.background, padding: 16, gap: 12 }}>{children}</View>
  );
}

export function H({ children }: { children: string }) {
  const c = useTheme();
  return (
    <Text
      accessibilityRole="header"
      style={{ color: c.foreground, fontSize: 22, fontWeight: '600' }}
    >
      {children}
    </Text>
  );
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  const c = useTheme();
  return (
    <Text style={{ color: muted ? c['muted-foreground'] : c.foreground, fontSize: 16 }}>
      {children}
    </Text>
  );
}

export function Field(props: TextInputProps & { label: string; error?: string }) {
  const c = useTheme();
  const { label, error, ...rest } = props;
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: c.foreground, fontSize: 14, fontWeight: '500' }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c['muted-foreground']}
        style={[
          styles.input,
          {
            borderColor: error ? c.negative : c.border,
            color: c.foreground,
            backgroundColor: c.card,
          },
        ]}
        {...rest}
      />
      {error ? <Text style={{ color: c.negative, fontSize: 14 }}>{error}</Text> : null}
    </View>
  );
}

export function Button({
  title,
  onPress,
  disabled,
  tone = 'primary',
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: 'primary' | 'secondary';
}) {
  const c = useTheme();
  const primary = tone === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        {
          backgroundColor: primary ? c.primary : c.secondary,
          opacity: disabled ? 0.5 : 1,
          borderColor: c.border,
        },
      ]}
    >
      <Text
        style={{
          color: primary ? c['primary-foreground'] : c['secondary-foreground'],
          fontSize: 16,
          fontWeight: '600',
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}

/** A choice list as large tappable rows (a native picker is avoided so it works with screen readers and large text). */
export function Choices({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  const c = useTheme();
  return (
    <View style={{ gap: 4 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={{ color: c.foreground, fontSize: 14, fontWeight: '500' }}>{label}</Text>
      {options.length === 0 ? (
        <Text style={{ color: c['muted-foreground'] }}>None available yet.</Text>
      ) : null}
      {options.map((o) => (
        <Pressable
          key={o.id}
          accessibilityRole="radio"
          accessibilityState={{ selected: o.id === value }}
          onPress={() => onChange(o.id)}
          style={[
            styles.choice,
            { borderColor: o.id === value ? c.primary : c.border, backgroundColor: c.card },
          ]}
        >
          <Text style={{ color: c.foreground, fontSize: 16 }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 8, padding: 12, fontSize: 16, minHeight: 48 },
  button: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choice: {
    borderWidth: 1.5,
    borderRadius: 8,
    padding: 12,
    minHeight: 48,
    justifyContent: 'center',
  },
});
