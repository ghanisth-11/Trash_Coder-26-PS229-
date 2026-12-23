import { App } from '@/components/app';
import { allPaths } from '@/lib/routes';

/** One static page per app path; the client router in components/app.tsx picks the screen. */
export function generateStaticParams() {
  return allPaths.filter((path) => path !== '/').map((path) => ({ segments: path.slice(1).split('/') }));
}

export default function RoutePage() {
  return <App />;
}
