import type { Metadata } from 'next';
import { TagsPage } from '@/components/pages/tags';

export const metadata: Metadata = { title: 'Tags' };

export default function TagsRoute() {
  return <TagsPage />;
}
