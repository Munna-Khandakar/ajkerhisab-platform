'use client';

/* eslint-disable react/jsx-no-literals -- rendered when the session (and so the language) could not load, so it shows both languages. */
import { Button, Card } from '@ajkerhisab/ui';

/** Last-resort error screen (for example, the API is unreachable while loading the session). */
export default function RootError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <Card className="grid max-w-md gap-3 p-6" role="alert">
        <h1 className="text-xl font-extrabold">Something went wrong · কিছু একটা সমস্যা হয়েছে</h1>
        <p className="text-muted-foreground">
          We couldn’t load AjkerHisab. Check your connection and try again. · সংযোগ দেখে আবার চেষ্টা
          করুন।
        </p>
        <Button variant="primary" onClick={reset} className="w-fit">
          Try again · আবার চেষ্টা করুন
        </Button>
      </Card>
    </main>
  );
}
