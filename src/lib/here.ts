import type { NextRequest } from 'next/server';

/** An absolute URL on the same host the visitor used (keeps sign-in cookies valid). */
export function here(req: NextRequest, path: string) {
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.host;
  const proto = req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '');
  return new URL(path, `${proto}://${host}`);
}
