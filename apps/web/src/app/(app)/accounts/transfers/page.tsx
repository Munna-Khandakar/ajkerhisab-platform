import type { Metadata } from 'next';
import { BuildingPage } from '@/components/building-page';

export const metadata: Metadata = { title: 'Account transfers' };

/** Transfers arrive with transactions (P3-07). Explicit route: `/accounts/[accountId]` would match it. */
export default function TransfersPage() {
  return <BuildingPage label="nav.accounts.transfers" />;
}
