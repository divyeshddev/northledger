import type { Metadata } from 'next';
import { TasksList } from './tasks-list';

export const metadata: Metadata = { title: 'Tasks', robots: { index: false } };

export default function TasksPage() {
  return <TasksList />;
}
