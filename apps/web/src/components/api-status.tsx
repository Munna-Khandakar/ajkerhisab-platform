import { getApiStatus } from '@/lib/api';

/** Server Component: live API/database readiness. Rendered per request inside <Suspense>. */
export async function ApiStatus() {
  const status = await getApiStatus();
  const items = status.reachable
    ? [
        { label: 'API', ok: true },
        { label: 'Database', ok: status.readiness.checks.database === 'ok' },
      ]
    : [
        { label: 'API', ok: false },
        { label: 'Database', ok: false },
      ];
  return (
    <ul className="grid gap-2" aria-label="Service status">
      {items.map((item) => (
        <li
          key={item.label}
          className="flex items-center justify-between rounded-md bg-control px-3 py-2 text-sm"
        >
          <span>{item.label}</span>
          <span
            className={item.ok ? 'font-semibold text-success' : 'font-semibold text-danger'}
            data-testid={`status-${item.label.toLowerCase()}`}
          >
            {item.ok ? 'Connected' : 'Unavailable'}
          </span>
        </li>
      ))}
    </ul>
  );
}
