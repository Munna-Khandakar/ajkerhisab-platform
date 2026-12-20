import type { Metadata } from 'next';
import { AccountsPage } from '@/components/pages/accounts';

export const metadata: Metadata = { title: 'Accounts & wallets' };

export default function Accounts() {
  return <AccountsPage />;
}
