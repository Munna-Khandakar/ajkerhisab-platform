import { redirect } from 'next/navigation';

/** The app lives under /dashboard; the proxy sends signed-out visitors to /sign-in. */
export default function Home() {
  redirect('/dashboard');
}
