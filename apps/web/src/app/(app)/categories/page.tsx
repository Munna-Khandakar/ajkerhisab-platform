import type { Metadata } from 'next';
import { CategoriesPage } from '@/components/pages/categories';

export const metadata: Metadata = { title: 'Categories' };

export default function CategoriesRoute() {
  return <CategoriesPage />;
}
