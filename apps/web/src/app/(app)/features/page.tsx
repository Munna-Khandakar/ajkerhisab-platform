import type { Metadata } from 'next';
import { ExploreFeatures } from '@/components/pages/features';

export const metadata: Metadata = { title: 'Explore Features' };

export default function FeaturesPage() {
  return <ExploreFeatures />;
}
