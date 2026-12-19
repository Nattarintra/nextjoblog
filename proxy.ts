import { createServerClient, isChunkLike } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import {
  getSupabaseAuthCookieStorageKey,
  getSupabaseConfig,
  SupabaseConfigError,
} from "@/lib/supabase/config";
import { applyProtectedCacheControl } from "@/lib/auth/protected-cache";
import { buildSessionExpiredLoginUrl } from "@/lib/auth/login-redirect";
import { createAuthRedirect } from "@/lib/auth/redirect-response";
import { REQUEST_PATH_HEADER } from "@/lib/auth/request-path";
import { decideRouteAccess } from "@/lib/auth/route-access";
import { classifyClaimsResult, classifyThrown } from "@/lib/auth/session-state";
import { getSessionLifetimeMs } from "@/lib/session/config";

function requestSearchWithoutRsc(search: string): string {
  const params = new URLSearchParams(search);
  params.delete("_rsc");
  const result = params.toString();
  return result === "" ? "" : `?${result}`;
}

function readAuthSessionCookie(
  cookies: readonly { name: string; value: string }[],
  storageKey: string,
): { accessToken: string; refreshToken: string } | undefined {
  const directCookie = cookies.find(({ name }) => name === storageKey);
  const chunkCookies = cookies
    .filter(({ name }) => isChunkLike(name, storageKey))
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true }));
  const rawValue = directCookie?.value ?? chunkCookies.map(({ value }) => value).join("");

  let decodedValue: string;
  try {
    decodedValue = decodeURIComponent(rawValue);
  } catch {
    return undefined;
  }

  if (!decodedValue.startsWith("base64-")) return undefined;

  try {
    const base64 = decodedValue
      .slice("base64-".length)
      .replaceAll("-", "+")
      .replaceAll("_", "/");
    const encoded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const session = JSON.parse(atob(encoded)) as {
      access_token?: unknown;
      refresh_token?: unknown;
    };
    if (typeof session.access_token !== "string" || typeof session.refresh_token !== "string") {
      return undefined;
    }
    return { accessToken: session.access_token, refreshToken: session.refresh_token };
  } catch {
    return undefined;
  }
}

function hasExpiredSessionCookie(
  cookies: readonly { name: string; value: string }[],
  storageKey: string,
): boolean {
  const session = readAuthSessionCookie(cookies, storageKey);
  if (!session) return false;

  try {
    const payload = session.accessToken.split(".")[1];
    if (!payload) return false;
    const encoded = payload.replaceAll("-", "+").replaceAll("_", "/");
    const claims = JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="))) as {
      amr?: Array<{ timestamp?: unknown } | string>;
    };
    const firstAmr = claims.amr?.[0];
    if (!firstAmr || typeof firstAmr === "string" || typeof firstAmr.timestamp !== "number") {
      return false;
    }
    return Date.now() >= firstAmr.timestamp * 1000 + getSessionLifetimeMs();
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const pathname = request.nextUrl.pathname;
  const search = requestSearchWithoutRsc(request.nextUrl.search);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(REQUEST_PATH_HEADER, `${pathname}${search}`);
  const forwardedRequest = { request: { headers: requestHeaders } };
  let response = NextResponse.next(forwardedRequest);

  let config;
  try {
    config = getSupabaseConfig();
  } catch (error) {
    if (!(error instanceof SupabaseConfigError)) {
      throw error;
    }

    // Fail open: pass the request through unauthenticated rather than
    // exposing provider credentials or a stack trace to the browser. Server
    // Actions independently validate configuration on the render tier.
    console.error("Supabase configuration invalid", {
      event: "supabase_config_invalid",
      reason: error.reason,
    });
    return response;
  }

  // Matching the request-time URL's hostname derivation (rather than a fixed
  // literal name) is what lets us find every auth cookie to clear, chunked
  // or not. See getSupabaseAuthCookieStorageKey for the formula contract.
  const authCookieStorageKey = getSupabaseAuthCookieStorageKey(config.url);

  const supabase = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        response = NextResponse.next(forwardedRequest);

        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });

        Object.entries(headers).forEach(([name, value]) => {
          response.headers.set(name, value);
        });
      },
    },
  });

  let authState;
  try {
    const { data, error } = await supabase.auth.getClaims();
    authState = classifyClaimsResult({ data, error });
  } catch (error) {
    authState = classifyThrown(error);
  }

  // A confirmed-expired session (GoTrue's `session_expired`, i.e. the
  // timebox was exceeded) was a real session that is now dead — clear its
  // cookies so the browser stops presenting it. A missing/corrupted session
  // (no error, or any other error shape) has nothing meaningful to clear and
  // must not surface as an error; it just falls through as logged-out.
  const expiredAuthCookieNames =
    authState.kind === "unauthenticated" && authState.reason === "expired"
      ? request.cookies
      .getAll()
      .filter(({ name }) => isChunkLike(name, authCookieStorageKey))
      .map(({ name }) => name)
      : [];

  // GoTrue can report an expired timeboxed session as "missing" or "invalid" after it has
  // already invalidated the refresh token. The request still carries the
  // valid session cookie at that point, so preserve the expired-session UX
  // while clearing the cookie on this response. Malformed cookies remain
  // ordinary logged-out redirects.
  const hasValidSessionCookie = readAuthSessionCookie(
    request.cookies.getAll(),
    authCookieStorageKey,
  ) !== undefined;
  const sessionCookieExpired = hasExpiredSessionCookie(
    request.cookies.getAll(),
    authCookieStorageKey,
  );
  const effectiveAuthState =
    sessionCookieExpired
      ? { kind: "unauthenticated" as const, reason: "expired" as const }
      : authState.kind === "unauthenticated" &&
          (authState.reason === "missing" || authState.reason === "invalid") &&
          hasValidSessionCookie
        ? { ...authState, reason: "expired" as const }
        : authState;
  const effectiveExpiredAuthCookieNames =
    effectiveAuthState.kind === "unauthenticated" && effectiveAuthState.reason === "expired"
      ? request.cookies
        .getAll()
        .filter(({ name }) => isChunkLike(name, authCookieStorageKey))
        .map(({ name }) => name)
      : expiredAuthCookieNames;

  effectiveExpiredAuthCookieNames.forEach((name) => response.cookies.delete(name));

  const decision = decideRouteAccess({
    pathname,
    search,
    authState: effectiveAuthState.kind,
  });

  if (decision.action === "redirect") {
    // A confirmed-expired session gets the informational login state; a missing
    // or invalid one keeps the plain login redirect.
    const location =
      effectiveAuthState.kind === "unauthenticated" && effectiveAuthState.reason === "expired"
        ? buildSessionExpiredLoginUrl(`${pathname}${search}`)
        : decision.location;
    const redirect = createAuthRedirect(location, request.url, response);

    // The proxy may have accumulated refresh-cookie writes before it learned
    // that the session was expired. Re-apply deletion to the final redirect
    // response so those writes cannot turn an expired cookie into an empty,
    // session-scoped cookie.
    effectiveExpiredAuthCookieNames.forEach((name) => redirect.cookies.delete(name));
    return redirect;
  }

  return applyProtectedCacheControl(response, pathname);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
