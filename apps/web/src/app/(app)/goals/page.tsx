import type { Metadata } from 'next';
import { GoalsPage } from '@/components/pages/goals';

export const metadata: Metadata = { title: 'Savings goals' };

export default function Goals() {
  return <GoalsPage />;
}
