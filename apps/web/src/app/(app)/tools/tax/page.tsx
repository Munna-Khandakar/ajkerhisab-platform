import type { Metadata } from 'next';
import { TaxCalculatorPage } from '@/components/pages/tax-calculator';

export const metadata: Metadata = { title: 'Income Tax Calculator' };

export default function Page() {
  return <TaxCalculatorPage />;
}
