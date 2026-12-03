import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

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

  // Signed-in pages (Feed, Profile, …): send visitors without a session to Login,
  // and bring them back to the same page afterwards.
  const path = request.nextUrl.pathname;
  const isPublic =
    path === '/' || path.startsWith('/login') || path.startsWith('/signup') || path.startsWith('/auth') || path.startsWith('/lotus/') ||
    // Password recovery and the legal pages must open without a session.
    path === '/forgot-password' || path === '/reset-password' || path === '/terms' || path === '/privacy' ||
    // API routes check the session (or the cron secret) themselves and answer 401 in JSON instead of redirecting.
    path.startsWith('/api/');
  if (!data?.claims && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    const redirect = NextResponse.redirect(url);
    // Keep any cookies Supabase just refreshed.
    supabaseResponse.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  return supabaseResponse
};
