import { NextRequest, NextResponse } from 'next/server';
import { corsOriginAllowed } from './shared/lib/corsOrigin';

const configuredOrigins = process.env.ALLOWED_ORIGINS || process.env.CORS_ORIGIN || '';
const corsNodeEnv = process.env.NODE_ENV || 'production';

function allowedCorsOrigin(request: NextRequest): string {
  const origin = request.headers.get('origin') || '';
  return corsOriginAllowed(origin, configuredOrigins, corsNodeEnv) ? origin.trim() : '';
}

function applyCors(request: NextRequest, response: NextResponse): NextResponse {
  const origin = allowedCorsOrigin(request);
  if (origin) {
    response.headers.set('Access-Control-Allow-Origin', origin);
    response.headers.set('Access-Control-Allow-Credentials', 'true');
    const vary = response.headers.get('Vary');
    if (!vary) {
      response.headers.set('Vary', 'Origin');
    } else if (!vary.toLowerCase().split(',').map((v) => v.trim()).includes('origin')) {
      response.headers.set('Vary', `${vary}, Origin`);
    }
  }
  return response;
}

function isPublicCompetitionPath(pathname: string, slug: string): boolean {
  if (slug) {
    return pathname === '' || pathname === '/' || pathname === '/rules' || pathname === '/scoreboard';
  }
  return (
    pathname === '/' ||
    pathname === '/competitions' ||
    /^\/competitions\/[^/]+\/?(?:rules\/?|scoreboard\/?)?$/.test(pathname)
  );
}

function applyPublicCache(request: NextRequest, response: NextResponse, slug: string): NextResponse {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return response;
  }
  if (
    request.headers.get('rsc') === '1' ||
    request.headers.has('next-router-prefetch') ||
    request.headers.has('next-router-state-tree') ||
    request.nextUrl.searchParams.has('_rsc')
  ) {
    return response;
  }
  if (!isPublicCompetitionPath(request.nextUrl.pathname, slug)) {
    return response;
  }
  response.headers.set('Cache-Control', 'public, max-age=30, s-maxage=30, stale-while-revalidate=30');
  return response;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hostname = request.headers.get('host') || '';
  // Handle CORS preflight requests
  if (request.method === 'OPTIONS') {
    const allowedOrigin = allowedCorsOrigin(request);
    const headers: Record<string, string> = {
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS, PATCH',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Url, Next-Router-Segment-Prefetch',
      'Access-Control-Max-Age': '86400',
    };
    if (allowedOrigin) {
      headers['Access-Control-Allow-Origin'] = allowedOrigin;
      headers['Access-Control-Allow-Credentials'] = 'true';
    }
    return new NextResponse(null, { status: 204, headers });
  }

  // Extract subdomain from hostname:
  // e.g. "operation-blackout.localhost:3002" -> slug "operation-blackout"
  // e.g. "operation-blackout.exoquest.dev" -> slug "operation-blackout"
  let slug = '';
  const hostWithoutPort = hostname.split(':')[0].toLowerCase();

  if (hostWithoutPort.endsWith('.comp.localhost')) {
    slug = hostWithoutPort.replace(/\.comp\.localhost$/, '');
  } else if (hostWithoutPort.endsWith('.localhost')) {
    slug = hostWithoutPort.replace(/\.localhost$/, '');
  } else if (hostWithoutPort.endsWith('.exoquest.dev')) {
    slug = hostWithoutPort.replace(/\.exoquest.dev$/, '');
  }

  // Ignore standard system / root subdomains
  const reserved = ['www', 'api', 'admin', 'writeup', 'practices', 'accounts', 'dev', 'static', 'cdn', 'competitions', 'host', 'localhost'];
  
  // ─── Case 1: Request is on a competition subdomain (e.g. trailctf.localhost:3002) ───────────
  if (slug && !reserved.includes(slug)) {
    // If accessing redundant nested path on subdomain, redirect to clean path
    if (pathname.startsWith(`/competitions/${slug}`)) {
      const subPath = pathname.replace(new RegExp(`^/competitions/${slug}`), '');
      const cleanPath = subPath === '/warden' ? '/organizer' : (subPath || '/');
      const cleanUrl = request.nextUrl.clone();
      cleanUrl.pathname = cleanPath;
      return applyCors(request, NextResponse.redirect(cleanUrl));
    }

    const url = request.nextUrl.clone();

    // Helper to return rewrite with CORS
    const applyRewrite = (targetUrl: URL) => {
      return applyPublicCache(request, applyCors(request, NextResponse.rewrite(targetUrl)), slug);
    };

    // Map subdomain root to the competition page
    if (pathname === '/' || pathname === '') {
      url.pathname = `/competitions/${slug}`;
      return applyRewrite(url);
    }

    // Staff management console routes live on port 3006 (Competitions Config Portal)
    if (pathname === '/organizer') {
      const configPort = process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL || 'http://localhost:3006';
      return NextResponse.redirect(new URL(`${configPort}/organizer/${slug}`));
    }
    if (pathname === '/console' || pathname === '/warden' || pathname === '/moderator') {
      const configPort = process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL || 'http://localhost:3006';
      return NextResponse.redirect(new URL(`${configPort}/warden/${slug}`));
    }

    // Map standard CTF routes
    if (pathname === '/challenges' || pathname.startsWith('/challenges/')) {
      url.pathname = `/competitions/${slug}${pathname}`;
      return applyRewrite(url);
    }
    if (pathname === '/scoreboard' || pathname.startsWith('/scoreboard/')) {
      url.pathname = `/competitions/${slug}${pathname}`;
      return applyRewrite(url);
    }
    if (pathname === '/teams' || pathname.startsWith('/teams/')) {
      url.pathname = `/competitions/${slug}${pathname}`;
      return applyRewrite(url);
    }
    if (pathname === '/rules' || pathname.startsWith('/rules/')) {
      url.pathname = `/competitions/${slug}${pathname}`;
      return applyRewrite(url);
    }
    if (pathname.startsWith('/arena')) {
      url.pathname = `/competitions/${slug}${pathname}`;
      return applyRewrite(url);
    }
  }

  // ─── Case 2: Apex domain accessing competition directly -> Redirect to Subdomain ───────────
  if (!slug && pathname.startsWith('/competitions/')) {
    const pathAfterComp = pathname.replace(/^\/competitions\/?/, '');
    const parts = pathAfterComp.split('/').filter(Boolean);

    if (parts.length >= 1 && !reserved.includes(parts[0])) {
      const compSlug = parts[0];
      const rest = parts.slice(1).join('/');
      const targetPath = rest ? (rest === 'warden' ? '/organizer' : `/${rest}`) : '/';

      // Next.js internal RSC prefetch / background fetch requests:
      // Rewrite locally instead of issuing cross-origin redirects that trigger browser CORS prefetch errors
      const isRsc =
        request.headers.get('rsc') === '1' ||
        request.headers.has('next-router-prefetch') ||
        request.headers.has('next-router-state-tree') ||
        request.nextUrl.searchParams.has('_rsc');

      if (isRsc) {
        return applyCors(request, NextResponse.next());
      }

      const port = hostname.includes(':') ? `:${hostname.split(':')[1]}` : '';
      const domain = hostname.split(':')[0];
      const isLocalhost = domain === 'localhost' || domain === '127.0.0.1';
      const protocol = request.nextUrl.protocol || 'http:';

      const targetHost = isLocalhost
        ? `${compSlug}.localhost${port}`
        : `${compSlug}.exoquest.dev`;

      const search = request.nextUrl.search || '';
      return applyCors(request, NextResponse.redirect(`${protocol}//${targetHost}${targetPath}${search}`));
    }
  }

  return applyPublicCache(request, applyCors(request, NextResponse.next()), slug);
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|icons|images).*)'],
};
