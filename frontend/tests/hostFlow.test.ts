import test from "node:test";
import assert from "node:assert/strict";
import {
  canHostSubmitPayment,
  formatHostPriceINR,
  hostStatusApiPath,
  paymentDetailsVisibleForStatus,
  paymentQrApiPath,
  paymentSubmitApiPath,
  verificationDestination,
} from "../src/shared/lib/hostFlow.ts";

test("email verification goes to the host status page with the token in the fragment, never to payment", () => {
  const destination = verificationDestination("comp-123", "signed.token");
  assert.equal(destination, "/host?request=comp-123#hostToken=signed.token");
  assert.equal(destination.includes("payment"), false);
});

test("verification destination without a token still goes to the host status page", () => {
  assert.equal(verificationDestination("comp-123", ""), "/host?request=comp-123");
});

test("host API paths are request-scoped and encoded", () => {
  assert.equal(hostStatusApiPath("a/b"), "/api/competitions/host/requests/a%2Fb");
  assert.equal(paymentQrApiPath("comp-1"), "/api/competitions/host/requests/comp-1/payment-qr");
  assert.equal(paymentSubmitApiPath("comp-1"), "/api/competitions/host/requests/comp-1/payment-submitted");
});

test("host can submit payment only from approved_awaiting_payment", () => {
  assert.equal(canHostSubmitPayment("pending_email_verification"), false);
  assert.equal(canHostSubmitPayment("pending_review"), false);
  assert.equal(canHostSubmitPayment("approved_awaiting_payment"), true);
  assert.equal(canHostSubmitPayment("payment_submitted"), false);
  assert.equal(canHostSubmitPayment("payment_confirmed"), false);
  assert.equal(canHostSubmitPayment("live"), false);
});

test("payment details are hidden until admin approval", () => {
  assert.equal(paymentDetailsVisibleForStatus("pending_email_verification"), false);
  assert.equal(paymentDetailsVisibleForStatus("pending_review"), false);
  assert.equal(paymentDetailsVisibleForStatus("rejected"), false);
  assert.equal(paymentDetailsVisibleForStatus("approved_awaiting_payment"), true);
  assert.equal(paymentDetailsVisibleForStatus("payment_submitted"), true);
});

test("prices format in INR from cents", () => {
  assert.equal(formatHostPriceINR(1500000), "₹15,000");
});
