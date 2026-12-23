import type { Metadata } from 'next';
import { AiConnect } from '@/components/pages/ai-connect';

export const metadata: Metadata = { title: 'AI Connect' };

export default function AiConnectPage() {
  return <AiConnect />;
}
