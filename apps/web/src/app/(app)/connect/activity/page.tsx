import type { Metadata } from 'next';
import { AiConnectActivity } from '@/components/pages/ai-connect-activity';

export const metadata: Metadata = { title: 'AI Connect activity' };

export default function AiConnectActivityRoute() {
  return <AiConnectActivity />;
}
