import { NextResponse, type NextRequest } from "next/server";

const IS_PLATFORM_ADMIN_SURFACE =
  process.env.NEXT_PUBLIC_CONSOLE_SURFACE === "platform-admin";

const ORGANIZER_ONLY_PREFIXES = [
  "/host",
  "/verify-competition-request",
  "/auth/organizer-login",
  "/login",
  "/organizer",
  "/warden",
  "/competitions",
];

const ORGANIZER_BLOCKED_PREFIXES = ["/host", "/verify-competition-request", "/auth/admin-login"];

function matchesPrefix(pathname: string, prefixes: string[]) {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (IS_PLATFORM_ADMIN_SURFACE) {
    if (matchesPrefix(pathname, ORGANIZER_ONLY_PREFIXES)) {
      return NextResponse.redirect(new URL("/", request.url));
    }
  } else if (matchesPrefix(pathname, ORGANIZER_BLOCKED_PREFIXES)) {
    const target = pathname === "/auth/admin-login" ? "/auth/organizer-login" : "/";
    return NextResponse.redirect(new URL(target, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
