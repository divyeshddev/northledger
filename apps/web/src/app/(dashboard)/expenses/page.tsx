import type { Metadata } from 'next';
import { ExpensesList } from './expenses-list';

export const metadata: Metadata = { title: 'Expenses', robots: { index: false } };

export default function ExpensesPage() {
  return <ExpensesList />;
}
