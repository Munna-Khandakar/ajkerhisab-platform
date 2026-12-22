import type { Metadata } from 'next';
import { PlanningReportPage } from '@/components/pages/reports-planning';

export const metadata: Metadata = { title: 'Budgets, savings & debt' };

export default function ReportRoute() {
  return <PlanningReportPage />;
}
