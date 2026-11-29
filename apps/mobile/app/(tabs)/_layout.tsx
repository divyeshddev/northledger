import { Tabs } from 'expo-router';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerTitleAlign: 'left' }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="expense" options={{ title: 'Expense' }} />
      <Tabs.Screen name="time" options={{ title: 'Time' }} />
      <Tabs.Screen name="trip" options={{ title: 'Trip' }} />
      <Tabs.Screen name="queue" options={{ title: 'To send' }} />
    </Tabs>
  );
}
