"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, CreditCard, MessageSquareText, RefreshCw, Rocket, XCircle } from "lucide-react";
import { HostSettingsPanel } from "@/app/platform-admin/HostSettingsPanel";
import apiClient from "@/shared/lib/apiClient";
import { RoleGuard } from "@/shared/components/auth/RoleGuard";
import { Navbar } from "@/shared/components/layout/Navbar";
import { Footer } from "@/shared/components/layout/Footer";
import { PageFrame } from "@/shared/components/layout/PageFrame";
import { Container } from "@/shared/components/layout/Container";
import { Button } from "@/shared/components/ui/Button";
import { Badge, humanize } from "@/shared/components/ui/Badge";
import { Dialog } from "@/shared/components/ui/Dialog";
import { Field } from "@/shared/components/ui/Field";
import { Textarea } from "@/shared/components/ui/Input";
import { EmptyState, InlineAlert, PageHeader, Skeleton } from "@/shared/components/ui/States";
import { Table, TBody, THead, Td, Th, Tr } from "@/shared/components/ui/Table";

interface AdminCompetition {
  id: string;
  title: string;
  slug: string;
  description: string;
  status: string;
  approvalStatus: string;
  rejectionReason: string;
  organizerName: string;
  organizerEmail: string;
  organization: string;
  plan: string;
  participationType: string;
  emailVerified: boolean;
  requestStatus: string;
  totalPriceCents: number;
  paymentSubmittedAt?: string | null;
  paymentConfirmedAt?: string | null;
  startTime: string;
  endTime: string;
  createdAt: string;
  updatedAt: string;
}

type ReviewFilter = "pending_email_verification" | "pending_review" | "approved_awaiting_payment" | "payment_submitted" | "payment_confirmed" | "live" | "rejected" | "all";
type ActionKind = "approve" | "reject" | "changes" | "confirm-payment" | "host-event";

const FILTERS: Array<{ value: ReviewFilter; label: string }> = [
  { value: "pending_email_verification", label: "Email pending" },
  { value: "pending_review", label: "Pending review" },
  { value: "approved_awaiting_payment", label: "Awaiting payment" },
  { value: "payment_submitted", label: "Payment submitted" },
  { value: "payment_confirmed", label: "Payment confirmed" },
  { value: "live", label: "Live" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
];

function requestStatusTone(status: string) {
  if (status === "live" || status === "payment_confirmed") return "ok" as const;
  if (status === "rejected") return "bad" as const;
  if (status === "payment_submitted" || status === "approved_awaiting_payment") return "warn" as const;
  if (status === "pending_review") return "signal" as const;
  return "neutral" as const;
}

function requestStatusLabel(status: string) {
  return humanize(status || "pending_review");
}

function formatINR(cents?: number) {
  return `₹${((cents || 0) / 100).toLocaleString("en-IN")}`;
}

function formatDate(iso?: string) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function PlatformAdminDashboard() {
  const [competitions, setCompetitions] = useState<AdminCompetition[]>([]);
  const [filter, setFilter] = useState<ReviewFilter>("pending_review");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [action, setAction] = useState<{ kind: ActionKind; competition: AdminCompetition } | null>(null);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadCompetitions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = filter === "all" ? {} : { requestStatus: filter };
      const res = await apiClient.get("/api/admin/competitions", { params });
      setCompetitions(Array.isArray(res.data?.competitions) ? res.data.competitions : []);
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || "Failed to load competition requests");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadCompetitions();
  }, [loadCompetitions]);

  const countsLabel = useMemo(() => {
    if (loading) return "Loading requests";
    const suffix = competitions.length === 1 ? "request" : "requests";
    return `${competitions.length} ${suffix}`;
  }, [competitions.length, loading]);

  const openAction = (kind: ActionKind, competition: AdminCompetition) => {
    setAction({ kind, competition });
    setMessage("");
    setActionError(null);
  };

  const closeAction = () => {
    if (submitting) return;
    setAction(null);
    setMessage("");
    setActionError(null);
  };

  const submitAction = async () => {
    if (!action) return;
    const { kind, competition } = action;
    const trimmed = message.trim();
    if (kind !== "approve" && kind !== "confirm-payment" && kind !== "host-event" && !trimmed) {
      setActionError(kind === "changes" ? "Describe the changes the organizer needs to make." : "Provide a rejection reason.");
      return;
    }
    setSubmitting(true);
    setActionError(null);
    try {
      let res;
      if (kind === "approve") {
        res = await apiClient.post(`/api/admin/competitions/${competition.id}/approve`, {});
      } else if (kind === "confirm-payment") {
        res = await apiClient.post(`/api/admin/competitions/${competition.id}/confirm-payment`, {});
      } else if (kind === "host-event") {
        res = await apiClient.post(`/api/admin/competitions/${competition.id}/host-event`, {});
      } else if (kind === "reject") {
        res = await apiClient.post(`/api/admin/competitions/${competition.id}/reject`, { reason: trimmed });
      } else {
        res = await apiClient.post(`/api/admin/competitions/${competition.id}/request-changes`, { message: trimmed });
      }
      setNotice(res.data?.message || "Request updated");
      setAction(null);
      setMessage("");
      await loadCompetitions();
    } catch (err: any) {
      setActionError(err.response?.data?.message || err.message || "Could not update the competition request");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageFrame>
      <Navbar />
      <RoleGuard>
        <main className="flex-1 py-8 sm:py-10">
          <Container className="space-y-6">
            <PageHeader
              title="Competition review queue"
              description="Review host applications, approve requests, confirm payments, and launch Host events. Approving a request only enables payment; credentials are issued by Host event after payment confirmation."
              actions={
                <Button variant="secondary" size="sm" onClick={loadCompetitions} isLoading={loading}>
                  <RefreshCw size={14} aria-hidden="true" />
                  Refresh
                </Button>
              }
              meta={<span>{countsLabel}</span>}
            />

            {notice && (
              <InlineAlert tone="ok" live action={<button type="button" onClick={() => setNotice(null)} className="text-xs text-fg-2 underline">Dismiss</button>}>
                {notice}
              </InlineAlert>
            )}

            <HostSettingsPanel />

            <div role="tablist" aria-label="Filter competition requests" className="flex flex-wrap gap-2">
              {FILTERS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  role="tab"
                  aria-selected={filter === item.value}
                  onClick={() => setFilter(item.value)}
                  className={
                    filter === item.value
                      ? "inline-flex h-8 items-center rounded-md border border-signal/40 bg-signal/10 px-3 text-sm font-medium text-signal"
                      : "inline-flex h-8 items-center rounded-md border border-line bg-surface px-3 text-sm text-fg-2 transition-colors hover:bg-raised hover:text-fg"
                  }
                >
                  {item.label}
                </button>
              ))}
            </div>

            {error ? (
              <InlineAlert
                tone="bad"
                live
                title="Couldn’t load the review queue"
                action={
                  <Button variant="secondary" size="sm" onClick={loadCompetitions}>
                    Try again
                  </Button>
                }
              >
                {error}
              </InlineAlert>
            ) : loading ? (
              <div aria-busy="true" aria-label="Loading competition requests" className="overflow-hidden rounded-lg border border-line bg-surface">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-center gap-6 border-t border-line px-4 py-4 first:border-t-0">
                    <div className="min-w-0 flex-1 space-y-2">
                      <Skeleton className="h-4 w-56 max-w-full" />
                      <Skeleton className="h-3 w-36" />
                    </div>
                    <Skeleton className="hidden h-5 w-20 md:block" />
                    <Skeleton className="hidden h-4 w-28 md:block" />
                    <Skeleton className="h-8 w-32" />
                  </div>
                ))}
              </div>
            ) : competitions.length === 0 ? (
              <EmptyState
                title="No competition requests here"
                body={filter === "pending_review" ? "There are no applications waiting for review." : "No competitions match this filter."}
              />
            ) : (
              <Table>
                <caption className="sr-only">Competition review queue</caption>
                <THead>
                  <tr>
                    <Th>Competition</Th>
                    <Th>Organizer</Th>
                    <Th>Plan</Th>
                    <Th>Request status</Th>
                    <Th>Total</Th>
                    <Th>Submitted</Th>
                    <Th align="right">Actions</Th>
                  </tr>
                </THead>
                <TBody>
                  {competitions.map((comp) => (
                    <Tr key={comp.id}>
                      <Td primary label="Competition" className="max-w-[20rem]">
                        <p className="truncate font-medium text-fg" title={comp.title}>{comp.title}</p>
                        <p className="mt-0.5 truncate font-mono text-xs text-fg-3">{comp.slug}</p>
                        {comp.rejectionReason && (
                          <p className="mt-1 line-clamp-2 max-w-[36ch] text-xs text-fg-3" title={comp.rejectionReason}>
                            Note: {comp.rejectionReason}
                          </p>
                        )}
                      </Td>
                      <Td label="Organizer" className="max-w-[15rem]">
                        <p className="truncate text-fg">{comp.organizerName || "—"}</p>
                        <p className="truncate text-xs text-fg-3">{comp.organizerEmail || "—"}</p>
                      </Td>
                      <Td label="Plan" className="capitalize">{comp.plan || "—"}</Td>
                      <Td label="Request status">
                        <Badge tone={requestStatusTone(comp.requestStatus)} dot>
                          {requestStatusLabel(comp.requestStatus)}
                        </Badge>
                        {!comp.emailVerified && comp.requestStatus === "pending_email_verification" && (
                          <p className="mt-1 text-xs text-fg-3">Email unverified</p>
                        )}
                      </Td>
                      <Td label="Total" className="whitespace-nowrap font-mono tabular-nums">
                        {formatINR(comp.totalPriceCents)}
                      </Td>
                      <Td label="Submitted" className="whitespace-nowrap font-mono text-label tabular-nums">
                        {formatDate(comp.createdAt)}
                      </Td>
                      <Td align="right" className="max-md:mt-2 max-md:justify-end">
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          {comp.requestStatus === "pending_review" && (
                            <>
                              <Button variant="primary" size="sm" onClick={() => openAction("approve", comp)}>
                                <Check size={14} aria-hidden="true" />
                                Approve
                              </Button>
                              <Button variant="secondary" size="sm" onClick={() => openAction("changes", comp)}>
                                <MessageSquareText size={14} aria-hidden="true" />
                                Request changes
                              </Button>
                              <Button variant="ghost" size="sm" onClick={() => openAction("reject", comp)}>
                                <XCircle size={14} aria-hidden="true" />
                                Reject
                              </Button>
                            </>
                          )}
                          {comp.requestStatus === "payment_submitted" && (
                            <Button variant="primary" size="sm" onClick={() => openAction("confirm-payment", comp)}>
                              <CreditCard size={14} aria-hidden="true" />
                              Confirm payment
                            </Button>
                          )}
                          {comp.requestStatus === "payment_confirmed" && (
                            <Button variant="primary" size="sm" onClick={() => openAction("host-event", comp)}>
                              <Rocket size={14} aria-hidden="true" />
                              Host event
                            </Button>
                          )}
                        </div>
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Container>
        </main>
      </RoleGuard>
      <Footer />

      <Dialog
        isOpen={Boolean(action)}
        onClose={closeAction}
        title={
          action?.kind === "approve"
            ? "Approve this request?"
            : action?.kind === "confirm-payment"
            ? "Confirm payment received?"
            : action?.kind === "host-event"
            ? "Launch Host event?"
            : action?.kind === "reject"
            ? "Reject this competition?"
            : "Request changes"
        }
        description={
          action
            ? `${action.competition.title} · ${action.competition.organizerEmail || "no organizer email"}`
            : undefined
        }
        footer={
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" onClick={closeAction} disabled={submitting}>
              Cancel
            </Button>
            <Button
              variant={action?.kind === "reject" ? "danger" : "primary"}
              onClick={submitAction}
              isLoading={submitting}
            >
              {action?.kind === "approve"
                ? "Approve request"
                : action?.kind === "confirm-payment"
                ? "Confirm payment"
                : action?.kind === "host-event"
                ? "Host event"
                : action?.kind === "reject"
                ? "Reject request"
                : "Send request"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {actionError && (
            <InlineAlert tone="bad" live>
              {actionError}
            </InlineAlert>
          )}
          {action?.kind === "approve" ? (
            <p className="text-sm leading-relaxed text-fg-2">
              The request moves to Awaiting payment and payment instructions/QR become visible to the host. Organizer credentials are not issued yet; they are sent only by Host event after payment is confirmed.
            </p>
          ) : action?.kind === "confirm-payment" ? (
            <p className="text-sm leading-relaxed text-fg-2">
              Confirm that payment has been received. The request moves to Payment confirmed and the Host event action becomes available. The competition does not go live yet.
            </p>
          ) : action?.kind === "host-event" ? (
            <p className="text-sm leading-relaxed text-fg-2">
              This launches the competition: it becomes live, organizer credentials are generated and emailed, and an audit entry is recorded. This action is only available after payment confirmation.
            </p>
          ) : (
            <Field
              label={action?.kind === "reject" ? "Rejection reason" : "Requested changes"}
              hint={
                action?.kind === "reject"
                  ? "Emailed to the organizer and stored on the request."
                  : "Sent to the organizer along with a link back to the host request form."
              }
              required
            >
              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={4}
                maxLength={2000}
                placeholder={
                  action?.kind === "reject"
                    ? "Explain why this application was rejected."
                    : "Describe what the organizer needs to update."
                }
              />
            </Field>
          )}
        </div>
      </Dialog>
    </PageFrame>
  );
}
