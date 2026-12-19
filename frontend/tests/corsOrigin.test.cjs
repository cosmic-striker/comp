require("./ts-hook.cjs");
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

process.env.ALLOWED_ORIGINS = "https://portal.example.com,https://custom.test:8443";
process.env.CORS_ORIGIN = "";
process.env.NODE_ENV = "development";

const { isOriginAllowed, corsOriginAllowed } = require("../src/shared/lib/corsOrigin.ts");

class FakeHeaders {
  constructor(init = {}) {
    this.values = new Map();
    for (const [key, value] of Object.entries(init)) {
      this.set(key, value);
    }
  }
  get(name) {
    return this.values.has(String(name).toLowerCase()) ? this.values.get(String(name).toLowerCase()) : null;
  }
  set(name, value) {
    this.values.set(String(name).toLowerCase(), String(value));
  }
  has(name) {
    return this.values.has(String(name).toLowerCase());
  }
}

class FakeResponse {
  constructor(body, init = {}) {
    this.body = body;
    this.status = init.status || 200;
    this.headers = new FakeHeaders(init.headers || {});
  }
  static next() {
    return new FakeResponse(null);
  }
  static rewrite(url) {
    return new FakeResponse(null, { headers: { "x-rewrite": String(url) } });
  }
  static redirect(url) {
    return new FakeResponse(null, { status: 307, headers: { location: String(url) } });
  }
}

const fakeNextServer = { NextResponse: FakeResponse };

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "next/server") return fakeNextServer;
  return originalLoad.call(this, request, parent, isMain);
};
const { middleware } = require("../src/middleware.ts");
Module._load = originalLoad;

function makeRequest({ method = "GET", url = "http://localhost:3002/", headers = {} } = {}) {
  const nextUrl = new URL(url);
  return {
    method,
    nextUrl,
    headers: new FakeHeaders({ host: nextUrl.host, ...headers }),
  };
}

test("origin policy accepts exact configured and approved hosts", () => {
  assert.equal(corsOriginAllowed("https://portal.example.com", process.env.ALLOWED_ORIGINS, "production"), true);
  assert.equal(corsOriginAllowed("https://custom.test:8443", process.env.ALLOWED_ORIGINS, "production"), true);
  assert.equal(isOriginAllowed("http://exoquest.dev", "", "production"), true);
  assert.equal(isOriginAllowed("https://trail.exoquest.dev", "", "production"), true);
  assert.equal(isOriginAllowed("https://trail.nip.io", "", "production"), true);
});

test("origin policy limits loopback to development or exact configuration", () => {
  assert.equal(isOriginAllowed("http://localhost:3002", "", "development"), true);
  assert.equal(isOriginAllowed("http://trail.localhost:3002", "", "development"), true);
  assert.equal(isOriginAllowed("http://127.0.0.1:3002", "", "development"), true);
  assert.equal(isOriginAllowed("http://localhost:3002", "", "production"), false);
  assert.equal(isOriginAllowed("http://localhost:3002", "http://localhost:3002", "production"), true);
});

test("origin policy rejects malformed, foreign and lookalike origins", () => {
  const rejected = [
    "",
    "null",
    "ftp://exoquest.dev",
    "https://exoquest.dev/",
    "https://exoquest.dev/path",
    "https://exoquest.dev?x=1",
    "https://exoquest.dev#frag",
    "https://exoquest.dev.",
    "https://exoquest.dev.evil.com",
    "https://evil-exoquest.dev",
    "https://exoquest.dev@evil.com",
    "https://user:pass@exoquest.dev",
    "https://evilnip.io",
    "http://localhost.evil.com",
    "http://127.0.0.1.evil.com",
    "https://evil.example",
  ];
  for (const origin of rejected) {
    assert.equal(isOriginAllowed(origin, process.env.ALLOWED_ORIGINS, "development"), false, origin);
  }
});

test("middleware only emits CORS headers for allowlisted origins", () => {
  const allowed = middleware(makeRequest({ headers: { origin: "https://portal.example.com" } }));
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://portal.example.com");
  assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
  assert.match(allowed.headers.get("vary"), /origin/i);

  const foreign = middleware(makeRequest({ headers: { origin: "https://evil.example" } }));
  assert.equal(foreign.headers.get("access-control-allow-origin"), null);
  assert.equal(foreign.headers.get("access-control-allow-credentials"), null);
});

test("middleware preflight never reflects disallowed origins or uses wildcard", () => {
  const allowed = middleware(
    makeRequest({ method: "OPTIONS", headers: { origin: "https://portal.example.com" } }),
  );
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://portal.example.com");
  assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");

  const foreign = middleware(makeRequest({ method: "OPTIONS", headers: { origin: "https://evil.example" } }));
  assert.equal(foreign.status, 204);
  assert.equal(foreign.headers.get("access-control-allow-origin"), null);
  assert.equal(foreign.headers.get("access-control-allow-credentials"), null);

  const noOrigin = middleware(makeRequest({ method: "OPTIONS" }));
  assert.equal(noOrigin.headers.get("access-control-allow-origin"), null);
  assert.equal(noOrigin.headers.get("access-control-allow-credentials"), null);
});

test("middleware redirect and RSC branches apply the same allowlist", () => {
  const allowedRedirect = middleware(
    makeRequest({
      url: "http://exoquest.dev/competitions/trail/rules",
      headers: { origin: "https://portal.example.com", host: "exoquest.dev" },
    }),
  );
  assert.equal(allowedRedirect.headers.get("access-control-allow-origin"), "https://portal.example.com");
  assert.equal(allowedRedirect.headers.get("location"), "http://trail.exoquest.dev/rules");

  const foreignRedirect = middleware(
    makeRequest({
      url: "http://exoquest.dev/competitions/trail/rules",
      headers: { origin: "https://evil.example", host: "exoquest.dev" },
    }),
  );
  assert.equal(foreignRedirect.headers.get("access-control-allow-origin"), null);

  const allowedRsc = middleware(
    makeRequest({
      url: "http://exoquest.dev/competitions/trail/rules",
      headers: { origin: "https://portal.example.com", host: "exoquest.dev", rsc: "1" },
    }),
  );
  assert.equal(allowedRsc.headers.get("access-control-allow-origin"), "https://portal.example.com");

  const foreignRsc = middleware(
    makeRequest({
      url: "http://exoquest.dev/competitions/trail/rules",
      headers: { origin: "https://evil.example", host: "exoquest.dev", rsc: "1" },
    }),
  );
  assert.equal(foreignRsc.headers.get("access-control-allow-origin"), null);
});
