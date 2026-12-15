import { NextResponse, type NextRequest } from 'next/server';

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set('x-school-language', request.nextUrl.pathname.startsWith('/en') ? 'en' : 'ru');
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ['/ru/:path*', '/en/:path*'] };
