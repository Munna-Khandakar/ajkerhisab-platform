import type { Metadata } from 'next';
import { ToolsPage } from '@/components/pages/tools';

export const metadata: Metadata = { title: 'All calculators' };

export default function Page() {
  return <ToolsPage />;
}
