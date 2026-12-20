import type { Metadata } from 'next';
import { GroupsPage } from '@/components/pages/groups';

export const metadata: Metadata = { title: 'Account groups' };

export default function Groups() {
  return <GroupsPage />;
}
