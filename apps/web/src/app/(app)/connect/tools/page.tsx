import type { Metadata } from 'next';
import { AiToolExplorer } from '@/components/pages/ai-tool-explorer';

export const metadata: Metadata = { title: 'AI tool explorer' };

export default function AiToolExplorerRoute() {
  return <AiToolExplorer />;
}
