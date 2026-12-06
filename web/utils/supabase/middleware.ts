import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

import { decide, isAlwaysOpen, readGate } from "@/lib/server/siteGate";

import { supabaseKey, supabaseUrl } from "./env";

export const updateSession = async (request: NextRequest) => {
  // Create an unmodified response
  let supabaseResponse = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(
    supabaseUrl!,
    supabaseKey!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    },
  );

  // Must run so refreshed auth cookies are written onto the response.
  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims;
  const path = request.nextUrl.pathname;

  // Main Website Switch, suspended accounts, Admin Panel access and the usual
  // login requirement for member pages, all decided on the server for every
  // page, page-data and /api request (see lib/server/siteGate.ts).
  const decision = isAlwaysOpen(path)
    ? ({ type: 'next' } as const)
    : decide(path, request.nextUrl.search, signedIn, await readGate(supabase, signedIn));

  const keepCookies = (res: NextResponse) => {
    // Keep any cookies Supabase just refreshed.
    supabaseResponse.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  };

  switch (decision.type) {
    case 'redirect': {
      const url = request.nextUrl.clone();
      const [pathname, query = ''] = decision.to.split('?');
      url.pathname = pathname;
      url.search = query ? `?${query}` : '';
      return keepCookies(NextResponse.redirect(url));
    }
    case 'rewrite': {
      const url = request.nextUrl.clone();
      const [pathname, query = ''] = decision.to.split('?');
      url.pathname = pathname;
      url.search = query ? `?${query}` : '';
      const res = NextResponse.rewrite(url, { status: decision.status });
      res.headers.set('cache-control', 'no-store');
      res.headers.set('x-robots-tag', 'noindex');
      if (decision.status === 503) res.headers.set('retry-after', '600');
      return keepCookies(res);
    }
    case 'json': {
      const res = NextResponse.json(decision.body, { status: decision.status, headers: { 'cache-control': 'no-store' } });
      return keepCookies(res);
    }
    default:
      return supabaseResponse;
  }
};
