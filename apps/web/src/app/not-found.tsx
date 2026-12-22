/* eslint-disable react/jsx-no-literals -- rendered outside the app providers, so it shows both languages. */
import Link from 'next/link';
import { Button, Card } from '@ajkerhisab/ui';

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <Card className="grid max-w-md gap-3 p-6">
        <h1 className="text-xl font-extrabold">Page not found · পেজটি পাওয়া যায়নি</h1>
        <Button asChild variant="primary" className="w-fit">
          <Link href="/dashboard">Dashboard · ড্যাশবোর্ড</Link>
        </Button>
      </Card>
    </main>
  );
}
