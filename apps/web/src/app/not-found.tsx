import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-[60dvh] max-w-lg flex-col items-start justify-center gap-4 px-4"
    >
      <h1 className="t-page-title">Page not found</h1>
      <p className="text-muted-foreground">
        The page you were looking for does not exist or has moved.
      </p>
      <Button asChild>
        <Link href="/">Go to the home page</Link>
      </Button>
    </main>
  );
}
