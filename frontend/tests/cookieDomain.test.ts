import test from "node:test";
import assert from "node:assert/strict";
import {
  isOfficialPlatformDomain,
  isHostedCompetitionSubdomain,
  getSafeCookieDomainSuffix,
} from "../src/shared/lib/cookieDomain.ts";

test("isOfficialPlatformDomain accepts core domains and localhost with ports", () => {
  assert.equal(isOfficialPlatformDomain("exoquest.dev"), true);
  assert.equal(isOfficialPlatformDomain("Competitions.ExoQuest.dev:3002"), true);
  assert.equal(isOfficialPlatformDomain("localhost:3000"), true);
  assert.equal(isOfficialPlatformDomain("127.0.0.1"), true);
});

test("isOfficialPlatformDomain rejects hosted competition subdomains", () => {
  assert.equal(isOfficialPlatformDomain("trailctf.exoquest.dev"), false);
  assert.equal(isOfficialPlatformDomain(""), false);
});

test("isHostedCompetitionSubdomain identifies non-core subdomains", () => {
  assert.equal(isHostedCompetitionSubdomain("trailctf.exoquest.dev"), true);
  assert.equal(isHostedCompetitionSubdomain("ctf2026.exoquest.dev:443"), true);
});

test("isHostedCompetitionSubdomain rejects official domains", () => {
  assert.equal(isHostedCompetitionSubdomain("competitions.exoquest.dev"), false);
  assert.equal(isHostedCompetitionSubdomain("exoquest.dev"), false);
});

test("getSafeCookieDomainSuffix returns host-only for hosted competition subdomains", () => {
  assert.equal(getSafeCookieDomainSuffix("trailctf.exoquest.dev"), "");
});

test("getSafeCookieDomainSuffix returns platform domain for official exoquest.dev", () => {
  assert.equal(getSafeCookieDomainSuffix("competitions.exoquest.dev"), "; domain=.exoquest.dev");
  assert.equal(getSafeCookieDomainSuffix("exoquest.dev"), "; domain=.exoquest.dev");
});

test("getSafeCookieDomainSuffix returns host-only for localhost", () => {
  const old = process.env.NEXT_PUBLIC_COOKIE_DOMAIN;
  delete process.env.NEXT_PUBLIC_COOKIE_DOMAIN;
  try {
    assert.equal(getSafeCookieDomainSuffix("localhost"), "");
  } finally {
    if (old === undefined) delete process.env.NEXT_PUBLIC_COOKIE_DOMAIN;
    else process.env.NEXT_PUBLIC_COOKIE_DOMAIN = old;
  }
});
