import createMiddleware from 'next-intl/middleware';
import {routing} from './i18n/routing';
import { NextRequest, NextResponse } from 'next/server';
 
const internationalization = createMiddleware(routing);
const desktopExcludedRoutes = [
  '/auth', '/payment', '/class-based', '/teacher', '/request-teacher', '/activities/join',
  '/admin/payments', '/admin/revenue', '/admin/subscriptions', '/admin/plans', '/admin/teacher-requests',
];

export default function middleware(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_DOZU_BUILD_PROFILE === 'desktop') {
    const segments = request.nextUrl.pathname.split('/');
    const locale = routing.locales.find((value) => value === segments[1]);
    const pathname = locale ? `/${segments.slice(2).join('/')}` : request.nextUrl.pathname;
    if (desktopExcludedRoutes.some((route) => pathname === route || pathname.startsWith(`${route}/`))) {
      return NextResponse.redirect(new URL(`/${locale ?? routing.defaultLocale}/home`, request.url));
    }
  }
  return internationalization(request);
}
 
export const config = {
  // Match all pathnames except for
  // - … if they start with `/api`, `/trpc`, `/_next` or `/_vercel`
  // - … the ones containing a dot (e.g. `favicon.ico`)
  matcher: '/((?!api|trpc|_next|_vercel|.*\\..*).*)'
};
