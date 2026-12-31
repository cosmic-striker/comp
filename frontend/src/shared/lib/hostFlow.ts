export function verificationDestination(competitionId: string, hostToken: string): string {
  const id = encodeURIComponent(competitionId);
  return `/host?request=${id}${hostToken ? `#hostToken=${encodeURIComponent(hostToken)}` : ""}`;
}

export function hostStatusApiPath(competitionId: string): string {
  return `/api/competitions/host/requests/${encodeURIComponent(competitionId)}`;
}

export function paymentQrApiPath(competitionId: string): string {
  return `/api/competitions/host/requests/${encodeURIComponent(competitionId)}/payment-qr`;
}

export function paymentSubmitApiPath(competitionId: string): string {
  return `/api/competitions/host/requests/${encodeURIComponent(competitionId)}/payment-submitted`;
}

export function canHostSubmitPayment(status: string): boolean {
  return status === "approved_awaiting_payment";
}

export function paymentDetailsVisibleForStatus(status: string): boolean {
  return (
    status === "approved_awaiting_payment" ||
    status === "payment_submitted" ||
    status === "payment_confirmed" ||
    status === "live"
  );
}

export function formatHostPriceINR(cents: number): string {
  return `₹${(cents / 100).toLocaleString("en-IN")}`;
}
