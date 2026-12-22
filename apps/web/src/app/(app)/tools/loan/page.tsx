import type { Metadata } from 'next';
import { LoanCalculatorPage } from '@/components/pages/loan-calculator';

export const metadata: Metadata = { title: 'Loan Calculator' };

export default function Page() {
  return <LoanCalculatorPage />;
}
