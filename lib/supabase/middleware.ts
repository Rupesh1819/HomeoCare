import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { buildCspHeader, generateCspNonce } from "@/lib/csp";
import { isMfaStepUpRequired } from "@/lib/mfa-policy";

export async function updateSession(request: NextRequest) {
  const nonce = generateCspNonce();
  const cspHeader = buildCspHeader(nonce, process.env.NODE_ENV === "production");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", cspHeader);

  const applyCsp = (response: NextResponse) => {
    response.headers.set("Content-Security-Policy", cspHeader);
    return response;
  };

  let supabaseResponse = applyCsp(
    NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    })
  );

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Gracefully fallback to demo mode only outside production if Supabase keys are placeholders
  if (
    !supabaseUrl ||
    !supabaseAnonKey ||
    supabaseUrl.includes("your-project") ||
    supabaseAnonKey.includes("your-anon-key")
  ) {
    if (process.env.NODE_ENV === "production") {
      const isAuthRoute =
        request.nextUrl.pathname.startsWith("/login") ||
        request.nextUrl.pathname.startsWith("/auth");
      if (!isAuthRoute) {
        const url = request.nextUrl.clone();
        url.pathname = "/login";
        return applyCsp(NextResponse.redirect(url));
      }
    }
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: any[]) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = applyCsp(
          NextResponse.next({
            request: {
              headers: requestHeaders,
            },
          })
        );
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Retrieves user session information safely
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // If user is not logged in and trying to access dashboard/admin routes, redirect to login
  const isAuthRoute =
    request.nextUrl.pathname.startsWith("/login") ||
    request.nextUrl.pathname.startsWith("/auth");

  if (!user && !isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return applyCsp(NextResponse.redirect(url));
  }

  // Enforce MFA step-up (AAL2) across all routes when user has a verified TOTP factor
  if (user && !isAuthRoute) {
    try {
      const { data: aalData, error: aalError } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (
        aalError ||
        !aalData ||
        isMfaStepUpRequired(aalData.currentLevel, aalData.nextLevel)
      ) {
        const url = request.nextUrl.clone();
        url.pathname = "/login";
        url.searchParams.set("mfa", "required");
        return applyCsp(NextResponse.redirect(url));
      }
    } catch {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("mfa", "required");
      return applyCsp(NextResponse.redirect(url));
    }
  }

  return supabaseResponse;
}
