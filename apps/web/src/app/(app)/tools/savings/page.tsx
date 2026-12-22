import type { Metadata } from 'next';
import { SavingsCalculatorPage } from '@/components/pages/savings-calculator';

export const metadata: Metadata = { title: 'Savings Calculator' };

export default function Page() {
  return <SavingsCalculatorPage />;
}
