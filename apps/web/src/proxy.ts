import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { webEnvironment } from './lib/env';
import { connectReturnPath } from './lib/return-path';

const SIGN_IN_PATH = '/sign-in';

function contentSecurityPolicy(nonce: string): string {
  const development = process.env.NODE_ENV === 'development';
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? ` 'unsafe-eval'` : ''}`,
    `style-src 'self' ${development ? `'unsafe-inline'` : `'nonce-${nonce}'`}`,
    `img-src 'self' data:`,
    `font-src 'self'`,
    `connect-src 'self'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join('; ');
}

/** Sets the content security policy, refreshes the session, and sends visitors to sign in. */
export async function proxy(request: NextRequest) {
  const policy = contentSecurityPolicy(Buffer.from(crypto.randomUUID()).toString('base64'));
  // Next.js reads the nonce from this request header and applies it to its own scripts.
  request.headers.set('Content-Security-Policy', policy);

  let response = NextResponse.next({ request });
  const { supabase, sessionCookie } = webEnvironment();

  if (supabase) {
    const client = createServerClient(supabase.url, supabase.publishableKey, {
      cookieOptions: sessionCookie,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (items, headers) => {
          for (const { name, value } of items) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of items) response.cookies.set(name, value, options);
          for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
        },
      },
    });
    const { data } = await client.auth.getClaims();

    if (!data && request.nextUrl.pathname !== SIGN_IN_PATH) {
      const signIn = new URL(SIGN_IN_PATH, request.url);
      const returnPath = connectReturnPath(request.nextUrl.pathname + request.nextUrl.search);
      if (returnPath) signIn.searchParams.set('next', returnPath);
      const redirect = NextResponse.redirect(signIn);
      for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
      response = redirect;
    }
  }

  response.headers.set('Content-Security-Policy', policy);
  return response;
}

// api/live checks the session itself, because a page cannot follow a redirect there.
export const config = {
  matcher: ['/((?!_next/static|_next/image|api/health|api/live|brand/|icon.svg).*)'],
};
