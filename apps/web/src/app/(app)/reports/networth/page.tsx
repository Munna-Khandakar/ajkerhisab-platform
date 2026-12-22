import type { Metadata } from 'next';
import { NetworthReportPage } from '@/components/pages/reports';

export const metadata: Metadata = { title: 'Net worth' };

export default function ReportRoute() {
  return <NetworthReportPage />;
}
