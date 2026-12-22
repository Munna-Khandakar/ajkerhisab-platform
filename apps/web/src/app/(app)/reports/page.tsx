import type { Metadata } from 'next';
import { ReportsOverviewPage } from '@/components/pages/reports';

export const metadata: Metadata = { title: 'Reports' };

export default function ReportRoute() {
  return <ReportsOverviewPage />;
}
