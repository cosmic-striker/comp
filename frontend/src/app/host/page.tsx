"use client";

import toast from "react-hot-toast";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, CreditCard, ExternalLink, Lock, Mail, RefreshCw, ShieldCheck, User, Users } from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import { canHostSubmitPayment, hostStatusApiPath, paymentDetailsVisibleForStatus, paymentQrApiPath, paymentSubmitApiPath } from "@/shared/lib/hostFlow";
import { Navbar } from "@/shared/components/layout/Navbar";
import { Footer } from "@/shared/components/layout/Footer";
import { PageFrame } from "@/shared/components/console/PageFrame";
import { Container } from "@/shared/components/layout/Container";
import { Button, buttonClasses } from "@/shared/components/console/Button";
import { Badge } from "@/shared/components/console/Badge";
import { Panel } from "@/shared/components/console/Card";
import { Field, FieldGroup, Switch } from "@/shared/components/console/Field";
import { Input, Textarea } from "@/shared/components/console/Input";
import { InlineAlert, KeyValue, PageHeader } from "@/shared/components/console/States";
import { cn } from "@/shared/lib/cn";

interface HostFeature {
  id: string;
  key: string;
  name: string;
  description: string;
  priceCents: number;
  active: boolean;
  sortOrder: number;
}

interface HostPlan {
  id: string;
  key: string;
  name: string;
  description: string;
  priceCents: number;
  maxDurationHours: number;
  maxWaves: number;
  maxInstances: number;
  maxTeamSize: number;
  subdomainEnabled: boolean;
  badge: string;
  isPopular: boolean;
  includedFeatureIds: string[];
  includedFeatures: HostFeature[];
}

interface HostSelectedFeature {
  id: string;
  key: string;
  name: string;
  description: string;
  priceCents: number;
  included: boolean;
}

interface HostRequestView {
  id: string;
  title: string;
  slug: string;
  status: string;
  requestStatus: string;
  plan: string;
  planName: string;
  organizerName: string;
  organizerEmail: string;
  totalPriceCents: number;
  selectedFeatures: HostSelectedFeature[];
  paymentSubmittedAt: string | null;
  paymentConfirmedAt: string | null;
  paymentInstructions: string;
  hasPaymentQr: boolean;
  paymentQrUrl: string;
}

const TERMINAL_STATES = new Set(["live", "rejected", "trashed"]);
const REQUEST_TOKEN_PREFIX = "exoquest_host_token_";

function formatINR(cents: number): string {
  return `₹${(cents / 100).toLocaleString("en-IN")}`;
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function extractHostToken(requestId: string): string {
  if (typeof window === "undefined" || !requestId) return "";
  const hash = window.location.hash.replace(/^#/, "");
  const hashParams = new URLSearchParams(hash);
  const fromHash = hashParams.get("hostToken") || "";
  const searchParams = new URLSearchParams(window.location.search);
  const fromQuery = searchParams.get("hostToken") || "";
  const token = fromHash || fromQuery;
  try {
    if (token) {
      localStorage.setItem(REQUEST_TOKEN_PREFIX + requestId, token);
    }
    return token || localStorage.getItem(REQUEST_TOKEN_PREFIX + requestId) || "";
  } catch {
    return token;
  }
}

function clearTokenFromAddress(): void {
  if (typeof window === "undefined") return;
  if (window.location.hash.includes("hostToken=") || window.location.search.includes("hostToken=")) {
    const url = window.location.pathname + `?request=${encodeURIComponent(new URLSearchParams(window.location.search).get("request") || "")}`;
    window.history.replaceState(null, "", url);
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case "pending_email_verification":
      return "Email not verified";
    case "pending_review":
      return "In review";
    case "approved_awaiting_payment":
      return "Awaiting payment";
    case "payment_submitted":
      return "Payment submitted";
    case "payment_confirmed":
      return "Payment confirmed";
    case "live":
      return "Live";
    case "rejected":
      return "Rejected";
    default:
      return status.replace(/_/g, " ");
  }
}

function statusTone(status: string): "ok" | "warn" | "bad" | "signal" | "neutral" {
  switch (status) {
    case "live":
      return "ok";
    case "payment_confirmed":
      return "ok";
    case "approved_awaiting_payment":
      return "signal";
    case "payment_submitted":
      return "warn";
    case "rejected":
      return "bad";
    default:
      return "neutral";
  }
}

function PricingLoading() {
  return (
    <div role="status" className="rounded-lg border border-line bg-surface px-6 py-10 text-center">
      <RefreshCw size={18} aria-hidden="true" className="mx-auto animate-spin text-fg-2" />
      <p className="mt-3 text-sm text-fg-2">Loading hosting plans…</p>
    </div>
  );
}

export default function HostCtfPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [plans, setPlans] = useState<HostPlan[]>([]);
  const [allFeatures, setAllFeatures] = useState<HostFeature[]>([]);
  const [pricingLoading, setPricingLoading] = useState(true);
  const [pricingError, setPricingError] = useState<string | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [selectedFeatureIds, setSelectedFeatureIds] = useState<string[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedRequestId, setSubmittedRequestId] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [submittedTitle, setSubmittedTitle] = useState("");
  const [submittedPlanName, setSubmittedPlanName] = useState("");

  const [requestId, setRequestId] = useState("");
  const [hostToken, setHostToken] = useState("");
  const [requestView, setRequestView] = useState<HostRequestView | null>(null);
  const [requestLoading, setRequestLoading] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [qrObjectUrl, setQrObjectUrl] = useState<string | null>(null);
  const [qrUnavailable, setQrUnavailable] = useState(false);
  const qrUrlRef = useRef<string | null>(null);

  const [organizerName, setOrganizerName] = useState("");
  const [organizerEmail, setOrganizerEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [contactPhone, setContactPhone] = useState("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [slug, setSlug] = useState("");
  const [slugStatus, setSlugStatus] = useState<{ checking: boolean; available?: boolean; message?: string }>({ checking: false });
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [teamBased, setTeamBased] = useState(true);
  const [maxTeamSize, setMaxTeamSize] = useState(4);
  const [dynamicScoring, setDynamicScoring] = useState(true);
  const [visibility, setVisibility] = useState<"public" | "unlisted" | "private">("public");
  const [rules, setRules] = useState(
    "1. No attacking the competition infrastructure or server backends.\n2. Do not share flags or solutions with other teams.\n3. Brute forcing flags is prohibited."
  );

  const selectedPlan = useMemo(() => plans.find((p) => p.id === selectedPlanId) || null, [plans, selectedPlanId]);

  const maxHours = selectedPlan?.maxDurationHours || 1;
  const durationHours = startTime && endTime
    ? (new Date(endTime).getTime() - new Date(startTime).getTime()) / (1000 * 60 * 60)
    : 0;

  const includedFeatureIdSet = useMemo(() => new Set(selectedPlan?.includedFeatureIds || []), [selectedPlan]);

  const optionalFeatures = useMemo(
    () => allFeatures.filter((f) => !includedFeatureIdSet.has(f.id)),
    [allFeatures, includedFeatureIdSet]
  );

  const selectedAddonFeatures = useMemo(
    () => optionalFeatures.filter((f) => selectedFeatureIds.includes(f.id)),
    [optionalFeatures, selectedFeatureIds]
  );

  const estimatedTotalCents = useMemo(() => {
    if (!selectedPlan) return 0;
    return selectedPlan.priceCents + selectedAddonFeatures.reduce((sum, f) => sum + f.priceCents, 0);
  }, [selectedPlan, selectedAddonFeatures]);

  const currentDateTimeStr = useMemo(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }, []);

  const minEndTimeStr = useMemo(() => {
    if (!startTime) return currentDateTimeStr;
    const d = new Date(startTime);
    d.setHours(d.getHours() + 1);
    const offset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - offset).toISOString().slice(0, 16);
  }, [startTime, currentDateTimeStr]);

  const formatDuration = (h: number): string => {
    if (h <= 0) return "0 Hours";
    if (h < 1) {
      const mins = Math.max(1, Math.round(h * 60));
      return `${mins} ${mins === 1 ? "Minute" : "Minutes"}`;
    }
    const wholeHours = Math.floor(h);
    const remainingMins = Math.round((h - wholeHours) * 60);
    if (remainingMins === 0) return `${wholeHours} ${wholeHours === 1 ? "Hour" : "Hours"}`;
    return `${wholeHours}h ${remainingMins}m`;
  };

  useEffect(() => {
    let cancelled = false;
    const loadPricing = async () => {
      setPricingLoading(true);
      setPricingError(null);
      try {
        const res = await apiClient.get("/api/competitions/host/pricing");
        const apiPlans: HostPlan[] = res.data?.plans || [];
        const apiFeatures: HostFeature[] = res.data?.features || [];
        if (cancelled) return;
        setPlans(apiPlans);
        setAllFeatures(apiFeatures);
        const preferred = apiPlans.find((p) => p.isPopular) || apiPlans.find((p) => p.key === "pro") || apiPlans[0];
        if (preferred) {
          setSelectedPlanId(preferred.id);
          setMaxTeamSize((current) => Math.min(Math.max(current, 1), preferred.maxTeamSize || current));
        }
      } catch (err: any) {
        if (!cancelled) {
          setPricingError(err.response?.data?.message || err.message || "Failed to load hosting plans.");
        }
      } finally {
        if (!cancelled) setPricingLoading(false);
      }
    };
    loadPricing();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedPlan) return;
    setMaxTeamSize((current) => Math.min(Math.max(1, current), selectedPlan.maxTeamSize || 20));
    setSelectedFeatureIds((current) => current.filter((id) => allFeatures.some((f) => f.id === id && !selectedPlan.includedFeatureIds.includes(f.id))));
  }, [selectedPlan, allFeatures]);

  // Restore request status from ?request=<id>#hostToken=<token> (set by the verification page).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("request") || "";
    if (!id) return;
    const token = extractHostToken(id);
    setRequestId(id);
    setHostToken(token);
    clearTokenFromAddress();
  }, []);

  const loadRequestStatus = useCallback(async (id: string, token: string, silent = false) => {
    if (!id || !token) return;
    if (!silent) setRequestLoading(true);
    setRequestError(null);
    try {
      const res = await apiClient.get(hostStatusApiPath(id), {
        headers: { "X-Host-Token": token },
      });
      const view: HostRequestView | null = res.data?.request || null;
      setRequestView(view);
    } catch (err: any) {
      const statusCode = err.response?.status;
      if (statusCode === 401 || statusCode === 403 || statusCode === 404) {
        try {
          localStorage.removeItem(REQUEST_TOKEN_PREFIX + id);
        } catch {}
        setRequestError(err.response?.data?.message || "This host access link is invalid or expired. Open the latest link from your verification email.");
      } else if (!silent) {
        setRequestError(err.response?.data?.message || err.message || "Failed to load request status.");
      }
    } finally {
      if (!silent) setRequestLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!requestId || !hostToken) return;
    loadRequestStatus(requestId, hostToken);
    const timer = setInterval(() => {
      loadRequestStatus(requestId, hostToken, true);
    }, 10000);
    return () => clearInterval(timer);
  }, [requestId, hostToken, loadRequestStatus]);

  // Fetch the payment QR through the authenticated host endpoint and display it as a local blob URL.
  useEffect(() => {
    const shouldLoad = paymentDetailsVisibleForStatus(requestView?.requestStatus || "") && requestView?.requestStatus === "approved_awaiting_payment" && requestView?.hasPaymentQr && requestId && hostToken;
    if (!shouldLoad) {
      if (qrUrlRef.current) {
        URL.revokeObjectURL(qrUrlRef.current);
        qrUrlRef.current = null;
      }
      setQrObjectUrl(null);
      setQrUnavailable(false);
      return;
    }
    let cancelled = false;
    const loadQr = async () => {
      try {
        const res = await apiClient.get(paymentQrApiPath(requestId), {
          headers: { "X-Host-Token": hostToken },
          responseType: "blob",
        });
        if (cancelled) return;
        if (qrUrlRef.current) URL.revokeObjectURL(qrUrlRef.current);
        const url = URL.createObjectURL(res.data);
        qrUrlRef.current = url;
        setQrObjectUrl(url);
        setQrUnavailable(false);
      } catch {
        if (!cancelled) {
          setQrObjectUrl(null);
          setQrUnavailable(true);
        }
      }
    };
    loadQr();
    return () => {
      cancelled = true;
    };
  }, [requestView?.requestStatus, requestView?.hasPaymentQr, requestId, hostToken]);

  useEffect(() => {
    return () => {
      if (qrUrlRef.current) URL.revokeObjectURL(qrUrlRef.current);
    };
  }, []);

  // Debounced subdomain check (only for plans that include a custom subdomain).
  useEffect(() => {
    if (!selectedPlan?.subdomainEnabled || !slug || slug.length < 2) {
      setSlugStatus({ checking: false });
      return;
    }
    setSlugStatus({ checking: true });
    const timer = setTimeout(async () => {
      try {
        const res = await apiClient.get(`/api/competitions/subdomain-check/${slug}`);
        setSlugStatus({ checking: false, available: res.data.available, message: res.data.message });
      } catch (err: any) {
        setSlugStatus({
          checking: false,
          available: false,
          message: err.response?.data?.message || err.message || "Invalid or unavailable slug",
        });
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [slug, selectedPlan?.subdomainEnabled]);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slug || slug === title.toLowerCase().replace(/[^a-z0-9]/g, "-")) {
      const generated = val
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 25);
      setSlug(generated);
    }
  };

  const toggleFeature = (featureId: string) => {
    setSelectedFeatureIds((current) =>
      current.includes(featureId) ? current.filter((id) => id !== featureId) : [...current, featureId]
    );
  };

  const validateDetails = (): string | null => {
    if (!selectedPlan) return "Please choose an available hosting plan.";
    if (!title.trim()) return "Competition title is required";
    if (!organizerEmail.trim() || !organizerEmail.includes("@")) {
      return "A valid organizer email address is required to receive verification and Organizer credentials";
    }
    if (!startTime || !endTime) return "Both start time and end time are required";
    const now = new Date();
    const chosenStart = new Date(startTime);
    if (chosenStart < new Date(now.getTime() - 2 * 60 * 1000)) {
      return "Competition start time cannot be in the past. Please select the current or a future time.";
    }
    if (new Date(endTime) <= chosenStart) return "End time must be strictly after the start time.";
    if (durationHours < 1) return "Competition duration must be at least 1 hour. Please extend the end date & time.";
    if (durationHours > maxHours) {
      return `Your scheduled event duration (${formatDuration(durationHours)}) exceeds the ${selectedPlan.name} plan limit of ${maxHours} hours.`;
    }
    if (selectedPlan.subdomainEnabled && slug && slugStatus.available === false) {
      return "Please choose an available custom subdomain slug";
    }
    if (selectedPlan.key === "custom" && selectedAddonFeatures.length === 0) {
      return "Select at least one feature for the custom plan.";
    }
    if (teamBased && (maxTeamSize < 1 || maxTeamSize > (selectedPlan.maxTeamSize || 20))) {
      return `Maximum team size must be between 1 and ${selectedPlan.maxTeamSize || 20} for the ${selectedPlan.name} plan.`;
    }
    return null;
  };

  const handleStep2Next = () => {
    const validationError = validateDetails();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setStep(3);
  };

  const handleCreateCTF = async () => {
    const validationError = validateDetails();
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!selectedPlan) return;
    setError(null);
    setSubmitting(true);
    try {
      const payload = {
        title,
        description,
        plan: selectedPlan.key,
        planId: selectedPlan.id,
        featureIds: selectedFeatureIds,
        slug: selectedPlan.subdomainEnabled && slug ? slug : undefined,
        startTime: new Date(startTime).toISOString(),
        endTime: new Date(endTime).toISOString(),
        teamBased,
        maxTeamSize: teamBased ? maxTeamSize : 1,
        participationType: teamBased ? "team" : "individual",
        teamSize: teamBased ? maxTeamSize : 1,
        rules,
        dynamicScoring,
        visibility,
        organizerName: organizerName.trim() || "Tournament Host",
        organizerEmail: organizerEmail.trim(),
        organization: organization.trim(),
        contactPhone: contactPhone.trim(),
      };
      const res = await apiClient.post("/api/competitions/request", payload);
      const comp = res.data?.competition || res.data;
      const id = comp?.id || "";
      setSubmittedRequestId(id);
      if (id) setRequestId(id);
      setSubmittedEmail(organizerEmail.trim());
      setSubmittedTitle(title.trim());
      setSubmittedPlanName(res.data?.planName || selectedPlan.name);
      if (id) {
        try {
          localStorage.setItem(REQUEST_TOKEN_PREFIX + "email_" + id, organizerEmail.trim());
        } catch {}
      }
      toast.success("Request received. Verify your email to send it to review.");
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || "Failed to submit competition application. Please check your inputs.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    const id = submittedRequestId || requestId || requestView?.id;
    const email = organizerEmail || submittedEmail || requestView?.organizerEmail;
    if (!id && !email) return;
    setResendingEmail(true);
    try {
      await apiClient.post("/api/competitions/resend-verification", { competitionId: id, email });
      toast.success("A fresh verification link has been sent to your email.");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to resend verification link.");
    } finally {
      setResendingEmail(false);
    }
  };

  const handlePaymentSubmitted = async () => {
    if (!requestId || !hostToken) return;
    setSubmittingPayment(true);
    try {
      await apiClient.post(
        paymentSubmitApiPath(requestId),
        {},
        { headers: { "X-Host-Token": hostToken } }
      );
      toast.success("Payment marked as submitted. An administrator will confirm it.");
      await loadRequestStatus(requestId, hostToken, true);
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to submit payment.");
      await loadRequestStatus(requestId, hostToken, true);
    } finally {
      setSubmittingPayment(false);
    }
  };

  const choiceClass = (selected: boolean) =>
    cn(
      "flex w-full flex-col items-start rounded-md border px-3.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
      selected ? "border-signal bg-signal/[0.06]" : "border-line-strong bg-canvas hover:border-fg-3/60"
    );

  // ─── Request status / payment panel (after email verification) ───────────
  const showStatusPanel = !!requestId;

  if (showStatusPanel) {
    const status = requestView?.requestStatus || "";
    const awaitingPayment = canHostSubmitPayment(status);
    return (
      <PageFrame>
        <Navbar />
        <main className="flex-1 py-8 sm:py-10">
          <Container>
            <div className="mx-auto max-w-[760px]">
              <PageHeader
                title="Your competition request"
                description="Track email verification, review, payment and launch from this page."
              />
              <div className="mt-6">
                {!hostToken ? (
                  <Panel>
                    <div className="border-b border-line px-6 py-6">
                      <Mail size={22} aria-hidden="true" className="text-signal" />
                      <h2 className="mt-4 text-lg font-semibold text-fg">
                        {submittedRequestId ? "Check your email to confirm the request" : "Open your host status link"}
                      </h2>
                      <p className="mt-2 text-sm leading-relaxed text-fg-2">
                        {submittedRequestId
                          ? `We sent a verification link to ${submittedEmail || "your email"}. After you open it, you will return here to track review and payment.`
                          : "A verified link from your email is required to view this request. Open the latest verification link you received."}
                      </p>
                    </div>
                    <div className="border-b border-line px-6 py-5">
                      <KeyValue
                        items={[
                          { label: "Competition", value: submittedTitle || requestId },
                          { label: "Plan", value: submittedPlanName || "—" },
                          { label: "Status", value: <Badge tone="neutral">Email not verified</Badge> },
                        ]}
                      />
                    </div>
                    <div className="px-6 py-5">
                      <h3 className="text-sm font-semibold text-fg">What happens next</h3>
                      <ol className="mt-3 space-y-3">
                        {[
                          ["Verify your email", "Open the verification link. This sends your request to platform review."],
                          ["Platform review", "The platform team approves or rejects the request."],
                          ["Payment", "After approval, payment instructions and a QR appear on this page. Submit payment when done."],
                          ["Host event", "After an administrator confirms payment, they launch your competition and issue credentials."],
                        ].map(([head, body], i) => (
                          <li key={head} className="flex gap-3">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong font-mono text-xs text-fg-3">
                              {i + 1}
                            </span>
                            <div className="text-sm">
                              <p className="font-medium text-fg">{head}</p>
                              <p className="mt-0.5 leading-relaxed text-fg-2">{body}</p>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                    <div className="flex flex-col gap-2 border-t border-line px-6 py-4 sm:flex-row">
                      <Button
                        variant="secondary"
                        onClick={handleResendVerification}
                        isLoading={resendingEmail}
                        leftIcon={<RefreshCw size={14} aria-hidden="true" />}
                      >
                        Resend verification email
                      </Button>
                      <Link href="/host" className={buttonClasses("ghost")}>
                        Submit another request
                      </Link>
                    </div>
                  </Panel>
                ) : requestLoading && !requestView ? (
                  <Panel>
                    <div className="px-6 py-10 text-center text-sm text-fg-2">Loading request status…</div>
                  </Panel>
                ) : requestError && !requestView ? (
                  <Panel>
                    <div className="px-6 py-6">
                      <InlineAlert tone="bad" live>
                        {requestError}
                      </InlineAlert>
                    </div>
                    <div className="border-t border-line px-6 py-4">
                      <Link href="/host" className={buttonClasses("ghost")}>
                        Back to host request
                      </Link>
                    </div>
                  </Panel>
                ) : requestView ? (
                  <div className="space-y-4">
                    <Panel>
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-6 py-6">
                        <div>
                          <h2 className="text-lg font-semibold text-fg">{requestView.title}</h2>
                          <p className="mt-1 text-sm text-fg-2">
                            {requestView.planName || requestView.plan || "Hosting plan"} · {formatINR(requestView.totalPriceCents)}
                          </p>
                        </div>
                        <Badge tone={statusTone(status)}>{statusLabel(status)}</Badge>
                      </div>
                      <div className="border-b border-line px-6 py-5">
                        <KeyValue
                          items={[
                            { label: "Organizer", value: `${requestView.organizerName || "Organizer"} (${requestView.organizerEmail})` },
                            { label: "Address", value: `${requestView.slug}.exoquest.dev`, mono: true },
                            { label: "Selected features", value: requestView.selectedFeatures?.length ? requestView.selectedFeatures.map((f) => f.name).join(", ") : "None" },
                            { label: "Payment submitted", value: formatDateTime(requestView.paymentSubmittedAt), mono: true },
                            { label: "Payment confirmed", value: formatDateTime(requestView.paymentConfirmedAt), mono: true },
                          ]}
                        />
                      </div>
                      <div className="px-6 py-5">
                        {requestError && (
                          <div className="mb-4">
                            <InlineAlert tone="warn" live>
                              {requestError}
                            </InlineAlert>
                          </div>
                        )}
                        {status === "pending_email_verification" && (
                          <div className="space-y-3">
                            <p className="flex items-start gap-2 text-sm text-fg-2">
                              <Mail size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-signal" />
                              Check your inbox and open the verification link to send this request to platform review.
                            </p>
                            <Button variant="secondary" onClick={handleResendVerification} isLoading={resendingEmail} leftIcon={<RefreshCw size={14} aria-hidden="true" />}>
                              Resend verification email
                            </Button>
                          </div>
                        )}
                        {status === "pending_review" && (
                          <InlineAlert tone="info">
                            Your email is verified and the platform team is reviewing the request. Payment is not available yet.
                          </InlineAlert>
                        )}
                        {status === "rejected" && (
                          <InlineAlert tone="bad">This request was rejected by the platform team. Contact support if you need more information.</InlineAlert>
                        )}
                        {status === "approved_awaiting_payment" && (
                          <div className="space-y-5">
                            <div>
                              <h3 className="flex items-center gap-2 text-sm font-semibold text-fg">
                                <CreditCard size={16} aria-hidden="true" className="text-signal" />
                                Complete payment
                              </h3>
                              <p className="mt-1 text-sm text-fg-2">
                                Your request was approved. Pay {formatINR(requestView.totalPriceCents)} using the instructions below, then mark the payment as submitted.
                              </p>
                            </div>
                            {requestView.paymentInstructions ? (
                              <div className="rounded-md border border-line bg-canvas px-4 py-3">
                                <p className="whitespace-pre-wrap text-sm leading-relaxed text-fg-2">{requestView.paymentInstructions}</p>
                              </div>
                            ) : (
                              <InlineAlert tone="warn">Payment instructions have not been configured yet. Please contact the platform team.</InlineAlert>
                            )}
                            {requestView.hasPaymentQr && (
                              <div className="rounded-md border border-line bg-canvas p-4">
                                <p className="text-sm font-medium text-fg">Payment QR</p>
                                {qrObjectUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={qrObjectUrl} alt="Payment QR code" className="mt-3 h-56 w-56 rounded border border-line bg-white object-contain p-2" />
                                ) : qrUnavailable ? (
                                  <p className="mt-2 text-sm text-bad">Unable to load the payment QR. Refresh the page or contact support.</p>
                                ) : (
                                  <p className="mt-2 text-sm text-fg-3">Loading payment QR…</p>
                                )}
                              </div>
                            )}
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                              <Button
                                onClick={handlePaymentSubmitted}
                                disabled={submittingPayment || !awaitingPayment || (!requestView.hasPaymentQr && !requestView.paymentInstructions)}
                                isLoading={submittingPayment}
                                leftIcon={<ShieldCheck size={15} aria-hidden="true" />}
                              >
                                I have paid — submit payment
                              </Button>
                              <span className="text-xs text-fg-3">An administrator will verify the payment before the competition can go live.</span>
                            </div>
                          </div>
                        )}
                        {status === "payment_submitted" && (
                          <div className="space-y-2">
                            <InlineAlert tone="warn">
                              Payment submitted {formatDateTime(requestView.paymentSubmittedAt)}. Waiting for an administrator to confirm it.
                            </InlineAlert>
                            <p className="text-sm text-fg-2">This page refreshes automatically. Your competition is not live yet.</p>
                          </div>
                        )}
                        {status === "payment_confirmed" && (
                          <InlineAlert tone="ok">
                            Payment confirmed {formatDateTime(requestView.paymentConfirmedAt)}. An administrator will use Host event to launch the competition and issue your organizer credentials.
                          </InlineAlert>
                        )}
                        {status === "live" && (
                          <div className="space-y-3">
                            <InlineAlert tone="ok">Your competition is live. Organizer credentials were sent by email.</InlineAlert>
                            <Link href={`/competitions/${requestView.slug}`} className={buttonClasses("primary")}>
                              View competition <ExternalLink size={14} aria-hidden="true" />
                            </Link>
                          </div>
                        )}
                      </div>
                    </Panel>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="ghost" onClick={() => loadRequestStatus(requestId, hostToken)} leftIcon={<RefreshCw size={14} aria-hidden="true" />}>
                        Refresh
                      </Button>
                      <Link href="/host" className={buttonClasses("ghost")}>
                        New host request
                      </Link>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </Container>
        </main>
        <Footer />
      </PageFrame>
    );
  }

  // ─── New host request flow ──────────────────────────────────────────────
  const steps = [
    { num: 1, label: "Plan" },
    { num: 2, label: "Details" },
    { num: 3, label: "Rules & review" },
  ] as const;

  const durationOutOfRange = durationHours < 1 || durationHours > maxHours;
  const formatWhen = (v: string) => (v ? new Date(v).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—");

  return (
    <PageFrame>
      <Navbar />
      <main className="flex-1 py-8 sm:py-10">
        <Container>
          <div className={cn("mx-auto", step === 1 ? "max-w-[1080px]" : "max-w-[720px]")}>
            <PageHeader
              title="Request a competition"
              description="Pick a plan, describe the event and set the rules. We verify your email, then the platform team reviews the request before it goes live."
            />

            {pricingLoading ? (
              <div className="mt-6">
                <PricingLoading />
              </div>
            ) : pricingError ? (
              <div className="mt-6">
                <InlineAlert tone="bad" live>
                  {pricingError}
                </InlineAlert>
              </div>
            ) : plans.length === 0 ? (
              <div className="mt-6">
                <InlineAlert tone="warn">No hosting plans are currently available. Please try again later.</InlineAlert>
              </div>
            ) : (
              <>
                <nav aria-label="Request progress" className="mt-6 border-b border-line">
                  <ol className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
                    {steps.map((s) => {
                      const isCurrent = step === s.num;
                      const isCompleted = step > s.num;
                      return (
                        <li key={s.num} className="shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (s.num === 1) setStep(1);
                              else if (s.num === 2) setStep(2);
                              else if (s.num === 3) handleStep2Next();
                            }}
                            aria-current={isCurrent ? "step" : undefined}
                            className={cn(
                              "flex h-11 items-center gap-2 border-b-2 px-3 text-sm transition-colors",
                              isCurrent ? "border-signal text-fg" : "border-transparent text-fg-2 hover:text-fg"
                            )}
                          >
                            <span
                              className={cn(
                                "flex h-5 w-5 items-center justify-center rounded-full border font-mono text-xs",
                                isCurrent && "border-signal text-signal",
                                isCompleted && "border-ok bg-ok/10 text-ok",
                                !isCurrent && !isCompleted && "border-line-strong text-fg-3"
                              )}
                            >
                              {isCompleted ? <Check size={12} aria-hidden="true" /> : s.num}
                            </span>
                            {s.label}
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </nav>

                {/* Step 1: dynamic plans + optional features */}
                {step === 1 && (
                  <section aria-labelledby="step1-title" className="mt-6 space-y-6">
                    <h2 id="step1-title" className="sr-only">
                      Choose a plan
                    </h2>
                    <div role="radiogroup" aria-label="Plan" className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                      {plans.map((plan) => {
                        const isSelected = selectedPlanId === plan.id;
                        return (
                          <button
                            key={plan.id}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            onClick={() => setSelectedPlanId(plan.id)}
                            className={cn(
                              "flex flex-col rounded-lg border p-5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
                              isSelected ? "border-signal bg-signal/[0.04]" : "border-line bg-surface hover:border-line-strong"
                            )}
                          >
                            <div className="flex w-full items-start justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-base font-semibold text-fg">{plan.name}</span>
                                  {plan.badge && <Badge tone={plan.isPopular ? "signal" : "neutral"}>{plan.badge}</Badge>}
                                </div>
                                <p className="mt-1 text-sm leading-relaxed text-fg-2">{plan.description}</p>
                              </div>
                              <span
                                aria-hidden="true"
                                className={cn(
                                  "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                                  isSelected ? "border-signal" : "border-line-strong"
                                )}
                              >
                                {isSelected && <span className="h-2 w-2 rounded-full bg-signal" />}
                              </span>
                            </div>
                            <p className="mt-4 flex items-baseline gap-1.5 border-b border-line pb-4">
                              <span className="font-mono text-2xl font-medium tabular-nums text-fg">{formatINR(plan.priceCents)}</span>
                              <span className="text-sm text-fg-3">per event</span>
                            </p>
                            <ul className="mt-4 space-y-2 text-sm leading-snug text-fg-2">
                              <li className="flex items-start gap-2"><Check size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-fg-3" /><span>Up to {plan.maxDurationHours} hours</span></li>
                              <li className="flex items-start gap-2"><Check size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-fg-3" /><span>{plan.maxWaves} waves · {plan.maxInstances} instances</span></li>
                              <li className="flex items-start gap-2"><Check size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-fg-3" /><span>Teams up to {plan.maxTeamSize}</span></li>
                              <li className="flex items-start gap-2">
                                {plan.subdomainEnabled ? <Check size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-fg-3" /> : <Lock size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-fg-3" />}
                                <span>{plan.subdomainEnabled ? "Custom subdomain" : "Standard path URL"}</span>
                              </li>
                              {plan.includedFeatures.map((f) => (
                                <li key={f.id} className="flex items-start gap-2"><Check size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-fg-3" /><span>{f.name}</span></li>
                              ))}
                            </ul>
                          </button>
                        );
                      })}
                    </div>

                    {selectedPlan && (
                      <Panel>
                        <div className="border-b border-line px-5 py-4 sm:px-6">
                          <h2 className="text-base font-semibold text-fg">Features for {selectedPlan.name}</h2>
                          <p className="mt-1 text-sm text-fg-2">
                            {selectedPlan.includedFeatures.length > 0
                              ? "Features included in your plan are already covered. Add optional features below for an additional price."
                              : selectedPlan.key === "custom"
                                ? "Build your own plan by selecting at least one feature."
                                : "Add optional features below for an additional price."}
                          </p>
                        </div>
                        <div className="space-y-4 px-5 py-5 sm:px-6">
                          {selectedPlan.includedFeatures.length > 0 && (
                            <div>
                              <p className="text-label font-medium text-fg">Included</p>
                              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                {selectedPlan.includedFeatures.map((f) => (
                                  <div key={f.id} className="flex items-start gap-2 rounded-md border border-line bg-canvas px-3 py-2 text-sm">
                                    <Check size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-ok" />
                                    <div>
                                      <p className="font-medium text-fg">{f.name}</p>
                                      <p className="text-xs text-fg-3">{f.description || f.key}</p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          {optionalFeatures.length > 0 && (
                            <div>
                              <p className="text-label font-medium text-fg">
                                {selectedPlan.key === "custom" ? "Select features" : "Optional add-ons"}
                              </p>
                              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                {optionalFeatures.map((f) => {
                                  const checked = selectedFeatureIds.includes(f.id);
                                  return (
                                    <label
                                      key={f.id}
                                      className={cn(
                                        "flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm transition-colors",
                                        checked ? "border-signal bg-signal/[0.04]" : "border-line bg-canvas hover:border-line-strong"
                                      )}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleFeature(f.id)}
                                        className="mt-1 h-4 w-4 accent-current"
                                      />
                                      <span className="min-w-0 flex-1">
                                        <span className="flex items-baseline justify-between gap-2">
                                          <span className="font-medium text-fg">{f.name}</span>
                                          <span className="shrink-0 font-mono text-xs tabular-nums text-fg-2">+{formatINR(f.priceCents)}</span>
                                        </span>
                                        <span className="mt-0.5 block text-xs text-fg-3">{f.description || f.key}</span>
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                          <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-line bg-canvas px-4 py-3">
                            <span className="text-sm text-fg-2">Estimated total</span>
                            <span className="font-mono text-xl font-medium tabular-nums text-fg">{formatINR(estimatedTotalCents)}</span>
                          </div>
                          {error && <InlineAlert tone="bad" live>{error}</InlineAlert>}
                        </div>
                        <div className="flex justify-end border-t border-line px-5 py-4 sm:px-6">
                          <Button onClick={() => { setError(null); setStep(2); }} rightIcon={<ArrowRight size={16} aria-hidden="true" />}>
                            Continue to event details
                          </Button>
                        </div>
                      </Panel>
                    )}
                  </section>
                )}

                {/* Step 2: details */}
                {step === 2 && selectedPlan && (
                  <section aria-label="Event details" className="mt-6">
                    <Panel>
                      <div className="space-y-8 px-5 py-6 sm:px-6">
                        <FieldGroup title="Competition" description="How the competition appears to players.">
                          <Field label="Title" required>
                            <Input
                              type="text"
                              placeholder="e.g. Cyber Apocalypse CTF 2026"
                              value={title}
                              onChange={(e) => handleTitleChange(e.target.value)}
                            />
                          </Field>

                          {!selectedPlan.subdomainEnabled ? (
                            <div className="rounded-md border border-line bg-canvas px-3.5 py-3">
                              <div className="flex min-w-0 gap-2.5">
                                <Lock size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-fg-3" />
                                <div className="min-w-0">
                                  <p className="text-label font-medium text-fg">Custom address is not included in {selectedPlan.name}</p>
                                  <p className="mt-0.5 break-words font-mono text-xs text-fg-3">/competitions/{slug || "slug"}</p>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <Field
                              label="Address"
                              controlId="host-slug"
                              hint={!slugStatus.message ? "Lowercase letters, numbers and hyphens." : undefined}
                              error={slugStatus.message && slugStatus.available === false ? slugStatus.message : undefined}
                            >
                              <div className="flex rounded-md border border-line-strong bg-canvas focus-within:border-signal focus-within:ring-2 focus-within:ring-signal/25">
                                <span className="flex items-center border-r border-line px-3 font-mono text-xs text-fg-3">https://</span>
                                <input
                                  type="text"
                                  id="host-slug"
                                  aria-describedby="host-slug-hint host-slug-error"
                                  aria-invalid={slugStatus.available === false && !!slugStatus.message ? true : undefined}
                                  placeholder="my-ctf"
                                  value={slug}
                                  onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                                  className="h-10 min-w-0 flex-1 bg-transparent px-3 font-mono text-sm text-fg placeholder:text-fg-3 focus:outline-none md:h-9"
                                  autoCapitalize="none"
                                  spellCheck={false}
                                />
                                <span className="flex items-center border-l border-line px-3 font-mono text-xs text-fg-3">.exoquest.dev</span>
                              </div>
                            </Field>
                          )}
                          {selectedPlan.subdomainEnabled && (slugStatus.checking || slugStatus.available) && (
                            <p className="-mt-2 flex items-center gap-1.5 text-xs" aria-live="polite">
                              {slugStatus.checking ? (
                                <span className="text-fg-3">Checking availability…</span>
                              ) : (
                                <span className="flex items-center gap-1.5 text-ok"><Check size={12} aria-hidden="true" />{slugStatus.message || "Available"}</span>
                              )}
                            </p>
                          )}

                          <Field label="Description" hint="Theme, target skill level and prizes. Shown on the competition page.">
                            <Textarea
                              rows={3}
                              value={description}
                              onChange={(e) => setDescription(e.target.value)}
                              placeholder="Describe your competition theme, target skill level, and prizes..."
                            />
                          </Field>
                        </FieldGroup>

                        <FieldGroup title="Schedule" description={`The ${selectedPlan.name} plan allows events of 1 to ${maxHours} hours.`}>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Starts" required hint="Now or later.">
                              <Input
                                type="datetime-local"
                                value={startTime}
                                min={currentDateTimeStr}
                                max="9999-12-31T23:59"
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val && val.split("-")[0]?.length > 4) return;
                                  setStartTime(val);
                                  if (val) {
                                    const startDate = new Date(val);
                                    startDate.setHours(startDate.getHours() + 1);
                                    const offset = startDate.getTimezoneOffset() * 60000;
                                    const minEndIso = new Date(startDate.getTime() - offset).toISOString().slice(0, 16);
                                    if (!endTime || new Date(endTime) < startDate) setEndTime(minEndIso);
                                  } else {
                                    setEndTime("");
                                  }
                                }}
                                className="font-mono"
                              />
                            </Field>
                            <Field label="Ends" required hint="At least 1 hour after the start.">
                              <Input
                                type="datetime-local"
                                value={endTime}
                                min={minEndTimeStr}
                                max="9999-12-31T23:59"
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val && val.split("-")[0]?.length > 4) return;
                                  setEndTime(val);
                                }}
                                className="font-mono"
                              />
                            </Field>
                          </div>

                          {startTime && endTime && (
                            <div
                              className={cn(
                                "flex flex-wrap items-center justify-between gap-2 rounded-md border px-3.5 py-2.5 text-sm",
                                durationOutOfRange ? "border-bad/35 bg-bad/[0.06]" : "border-line bg-canvas"
                              )}
                              aria-live="polite"
                            >
                              <span className="text-fg-2">
                                Duration{" "}
                                <span className={cn("font-mono tabular-nums", durationOutOfRange ? "text-bad" : "text-fg")}>{formatDuration(durationHours)}</span>
                                {durationHours < 1 && <span className="text-bad"> · minimum is 1 hour</span>}
                                {durationHours > maxHours && <span className="text-bad"> · {selectedPlan.name} allows up to {maxHours}h</span>}
                              </span>
                            </div>
                          )}
                        </FieldGroup>

                        <FieldGroup title="Organizer" description="We send the verification link here and, after the Host event is launched, your console access.">
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Full name">
                              <Input type="text" placeholder="e.g. Alex Mercer" value={organizerName} onChange={(e) => setOrganizerName(e.target.value)} autoComplete="name" />
                            </Field>
                            <Field label="Email" required>
                              <Input type="email" placeholder="e.g. alex@university.edu" value={organizerEmail} onChange={(e) => setOrganizerEmail(e.target.value)} autoComplete="email" />
                            </Field>
                            <Field label="Organization">
                              <Input type="text" placeholder="e.g. Cyber Defense Club" value={organization} onChange={(e) => setOrganization(e.target.value)} autoComplete="organization" />
                            </Field>
                            <Field label="Discord or phone">
                              <Input type="text" placeholder="e.g. @mercer#1337" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
                            </Field>
                          </div>
                        </FieldGroup>
                      </div>

                      <div className="space-y-3 border-t border-line px-5 py-4 sm:px-6">
                        {error && <InlineAlert tone="bad" live>{error}</InlineAlert>}
                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
                          <Button variant="ghost" onClick={() => setStep(1)} leftIcon={<ArrowLeft size={14} aria-hidden="true" />}>
                            Back to plans
                          </Button>
                          <Button onClick={handleStep2Next} rightIcon={<ArrowRight size={16} aria-hidden="true" />}>
                            Continue to rules
                          </Button>
                        </div>
                      </div>
                    </Panel>
                  </section>
                )}

                {/* Step 3: rules and review */}
                {step === 3 && selectedPlan && (
                  <section aria-label="Rules and review" className="mt-6">
                    <Panel>
                      <div className="space-y-8 px-5 py-6 sm:px-6">
                        <FieldGroup title="Format">
                          <div role="radiogroup" aria-label="Participation" className="grid gap-3 sm:grid-cols-2">
                            <button type="button" role="radio" aria-checked={teamBased} onClick={() => setTeamBased(true)} className={choiceClass(teamBased)}>
                              <span className="flex items-center gap-2 text-sm font-medium text-fg">
                                <Users size={15} aria-hidden="true" className={teamBased ? "text-signal" : "text-fg-3"} />
                                Teams
                              </span>
                              <span className="mt-1 text-xs leading-relaxed text-fg-2">Players compete in teams with shared submissions and a team scoreboard.</span>
                            </button>
                            <button type="button" role="radio" aria-checked={!teamBased} onClick={() => setTeamBased(false)} className={choiceClass(!teamBased)}>
                              <span className="flex items-center gap-2 text-sm font-medium text-fg">
                                <User size={15} aria-hidden="true" className={!teamBased ? "text-signal" : "text-fg-3"} />
                                Individual
                              </span>
                              <span className="mt-1 text-xs leading-relaxed text-fg-2">Every participant competes alone on an individual scoreboard.</span>
                            </button>
                          </div>

                          {teamBased && (
                            <Field label="Maximum team size" hint={`Between 1 and ${selectedPlan.maxTeamSize} players for this plan.`} className="max-w-[220px]">
                              <Input
                                type="number"
                                min={1}
                                max={selectedPlan.maxTeamSize}
                                value={maxTeamSize}
                                onChange={(e) => setMaxTeamSize(Number(e.target.value))}
                                className="font-mono tabular-nums"
                              />
                            </Field>
                          )}

                          <Switch
                            checked={dynamicScoring}
                            onCheckedChange={setDynamicScoring}
                            label="Dynamic scoring"
                            description="Challenge points decrease as more players solve them."
                          />
                        </FieldGroup>

                        <FieldGroup title="Visibility">
                          <div role="radiogroup" aria-label="Visibility" className="grid gap-3 sm:grid-cols-3">
                            {[
                              { id: "public", label: "Public", desc: "Listed on the arena" },
                              { id: "unlisted", label: "Unlisted", desc: "Anyone with the link" },
                              { id: "private", label: "Private", desc: "Invitation code required" },
                            ].map((v) => (
                              <button
                                key={v.id}
                                type="button"
                                role="radio"
                                aria-checked={visibility === v.id}
                                onClick={() => setVisibility(v.id as "public" | "unlisted" | "private")}
                                className={choiceClass(visibility === v.id)}
                              >
                                <span className="text-sm font-medium text-fg">{v.label}</span>
                                <span className="mt-0.5 text-xs text-fg-2">{v.desc}</span>
                              </button>
                            ))}
                          </div>
                        </FieldGroup>

                        <FieldGroup title="Rules">
                          <Field label="Competition rules" hint="Markdown is supported. Players see these before they join.">
                            <Textarea rows={6} value={rules} onChange={(e) => setRules(e.target.value)} className="font-mono text-label" />
                          </Field>
                        </FieldGroup>

                        <div>
                          <h3 className="text-base font-semibold text-fg">Review</h3>
                          <div className="mt-3 rounded-md border border-line bg-canvas px-4 py-3">
                            <KeyValue
                              items={[
                                { label: "Plan", value: `${selectedPlan.name} · ${formatINR(selectedPlan.priceCents)}` },
                                { label: "Add-ons", value: selectedAddonFeatures.length ? selectedAddonFeatures.map((f) => f.name).join(", ") : "None" },
                                { label: "Estimated total", value: formatINR(estimatedTotalCents) },
                                { label: "Title", value: title || "—" },
                                ...(selectedPlan.subdomainEnabled && slug ? [{ label: "Address", value: `${slug}.exoquest.dev`, mono: true }] : []),
                                { label: "Starts", value: formatWhen(startTime), mono: true },
                                { label: "Ends", value: formatWhen(endTime), mono: true },
                                { label: "Format", value: teamBased ? `Teams of up to ${maxTeamSize}` : "Individual" },
                                { label: "Verification email", value: organizerEmail || "—" },
                              ]}
                            />
                          </div>
                          <p className="mt-3 text-xs text-fg-3">
                            Final price is calculated by the server from the active plan and features. Payment is requested only after email verification and administrator approval; your competition goes live after payment confirmation and Host event.
                          </p>
                        </div>
                      </div>

                      <div className="space-y-3 border-t border-line px-5 py-4 sm:px-6">
                        {error && <InlineAlert tone="bad" live>{error}</InlineAlert>}
                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
                          <Button variant="ghost" onClick={() => setStep(2)} leftIcon={<ArrowLeft size={14} aria-hidden="true" />}>
                            Back
                          </Button>
                          <Button onClick={handleCreateCTF} disabled={submitting} isLoading={submitting}>
                            {submitting ? "Submitting…" : "Submit request"}
                          </Button>
                        </div>
                      </div>
                    </Panel>
                  </section>
                )}
              </>
            )}
          </div>
        </Container>
      </main>
      <Footer />
    </PageFrame>
  );
}
