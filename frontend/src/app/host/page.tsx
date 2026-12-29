"use client";

import toast from "react-hot-toast";
import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Lock, Mail, RefreshCw, User, Users } from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import { Navbar } from "@/shared/components/layout/Navbar";
import { Footer } from "@/shared/components/layout/Footer";
import { PageFrame } from "@/shared/components/console/PageFrame";
import { UpgradePlanModal } from "@/shared/components/competitions/UpgradePlanModal";
import { Container } from "@/shared/components/layout/Container";
import { Button, buttonClasses } from "@/shared/components/console/Button";
import { Badge } from "@/shared/components/console/Badge";
import { Panel } from "@/shared/components/console/Card";
import { Field, FieldGroup, Switch } from "@/shared/components/console/Field";
import { Input, Textarea } from "@/shared/components/console/Input";
import { InlineAlert, KeyValue, PageHeader } from "@/shared/components/console/States";
import { cn } from "@/shared/lib/cn";

interface Plan {
  id: "basic" | "pro" | "enterprise";
  name: string;
  badge?: string;
  price: string;
  period: string;
  description: string;
  features: string[];
  subdomainEnabled: boolean;
  maxParticipants: string;
  containerSupport: string;
  popular?: boolean;
}

const PLANS: Plan[] = [
  {
    id: "basic",
    name: "Basic",
    price: "₹5000",
    period: "Event",
    description: "Perfect for local clubs, study groups, and community hackathons.",
    features: [
      "Up to 200 Players",
      "Valid Up to 10 Hrs",
      "2 Waves Support",
      "Total Of 10 Instances",
      "No Cheat Detection",
      "Standard Path URL",
      "No Access Limited To Limited Themes",
      "No Export Data After Competition",
      "No Mail Service",
    ],
    subdomainEnabled: false,
    maxParticipants: "300 Players",
    containerSupport: "10 Dynamic Instances",
  },
  {
    id: "pro",
    name: "Pro",
    badge: "RECOMMENDED",
    price: "₹15000",
    period: "Event",
    description: "Engineered for university CTFs, corporate hackathons, and security summits.",
    features: [
      "Up to 800 players",
      "Valid Up to 50 Hrs",
      "10 Waves Support",
      "Total Of 25 Instances",
      "Cheat Detection System",
      "Custom Subdomain (yourname.exoquest.dev)",
      "Access Only Limited To Limited Themes",
      "Dynamic Docker Instances",
      "Advanced Scoreboard",
      "Access To Discord Webhooks",
      "Custom Mail Service",
      "1-Click Data Export After Competition",
    ],
    subdomainEnabled: true,
    maxParticipants: "3000 Players",
    containerSupport: "25 Dynamic Instances",
    popular: true,
  },
  {
    id: "enterprise",
    name: "Enterprise & University",
    price: "Negotiable",
    period: "",
    description: "Full white-label solution for national cyber competitions and defense leagues.",
    features: [
      "Custom Players",
      "Valid Up to 100 Hrs",
      "Custom Waves",
      "Total Of 50 Instances",
      "Advanced Cheat Detection System",
      "Custom IP Address Restriction",
      "Custom Subdomain",
      "Dynamic Docker Instances",
      "Access to Custom Themes",
      "Advanced Scoreboard",
      "Access To Discord Webhooks",
      "Custom Mail Service",
      "1-Click Data Export After Competition",
    ],
    subdomainEnabled: true,
    maxParticipants: "Unlimited",
    containerSupport: "50+ Dedicated Instances",
  },
];

export default function HostCtfPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedPlan, setSelectedPlan] = useState<"basic" | "pro" | "enterprise">("pro");
  const [submitting, setSubmitting] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Organizer Contact Information
  const [organizerName, setOrganizerName] = useState("");
  const [organizerEmail, setOrganizerEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submittedComp, setSubmittedComp] = useState<any>(null);
  const [upgradeModal, setUpgradeModal] = useState<{
    open: boolean;
    targetPlan?: "pro" | "enterprise";
    featureName?: string;
  }>({ open: false });

  // Form State
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [slug, setSlug] = useState("");
  const [slugStatus, setSlugStatus] = useState<{ checking: boolean; available?: boolean; message?: string }>({
    checking: false,
  });
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [teamBased, setTeamBased] = useState(true);
  const [maxTeamSize, setMaxTeamSize] = useState(4);
  const [dynamicScoring, setDynamicScoring] = useState(true);
  const [visibility, setVisibility] = useState<"public" | "unlisted" | "private">("public");
  const [rules, setRules] = useState(
    "1. No attacking the competition infrastructure or server backends.\n2. Do not share flags or solutions with other teams.\n3. Brute forcing flags is prohibited."
  );

  // Dynamic Current Date constraint (prevents selecting dates in the past)
  const currentDateTimeStr = useMemo(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }, []);

  const maxHours = selectedPlan === "basic" ? 10 : selectedPlan === "pro" ? 50 : 100;
  const durationHours = startTime && endTime
    ? (new Date(endTime).getTime() - new Date(startTime).getTime()) / (1000 * 60 * 60)
    : 0;

  const formatDuration = (h: number): string => {
    if (h <= 0) return "0 Hours";
    if (h < 1) {
      const mins = Math.max(1, Math.round(h * 60));
      return `${mins} ${mins === 1 ? "Minute" : "Minutes"}`;
    }
    const wholeHours = Math.floor(h);
    const remainingMins = Math.round((h - wholeHours) * 60);
    if (remainingMins === 0) {
      return `${wholeHours} ${wholeHours === 1 ? "Hour" : "Hours"}`;
    }
    return `${wholeHours}h ${remainingMins}m`;
  };

  const minEndTimeStr = useMemo(() => {
    if (!startTime) return currentDateTimeStr;
    const d = new Date(startTime);
    // Minimum 1 hour after start time
    d.setHours(d.getHours() + 1);
    const offset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - offset).toISOString().slice(0, 16);
  }, [startTime, currentDateTimeStr]);

  // Auto-slug generation from title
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

  // Debounced Subdomain Check
  useEffect(() => {
    if (!slug || slug.length < 2) {
      setSlugStatus({ checking: false });
      return;
    }

    setSlugStatus({ checking: true });
    const timer = setTimeout(async () => {
      try {
        const res = await apiClient.get(`/api/competitions/subdomain-check/${slug}`);
        setSlugStatus({
          checking: false,
          available: res.data.available,
          message: res.data.message,
        });
      } catch (err: any) {
        setSlugStatus({
          checking: false,
          available: false,
          message: err.response?.data?.message || err.message || "Invalid or unavailable slug",
        });
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [slug]);

  const handleStep2Next = () => {
    setError(null);
    if (!title.trim()) {
      setError("Competition title is required");
      return;
    }
    if (!organizerEmail.trim() || !organizerEmail.includes("@")) {
      setError("A valid organizer email address is required to receive verification and Organizer credentials");
      return;
    }
    if (!startTime || !endTime) {
      setError("Both start time and end time are required");
      return;
    }

    const now = new Date();
    const chosenStart = new Date(startTime);
    if (chosenStart < new Date(now.getTime() - 2 * 60 * 1000)) {
      setError("Competition start time cannot be in the past. Please select the current or a future time.");
      return;
    }
    if (new Date(endTime) <= chosenStart) {
      setError("End time must be strictly after the start time.");
      return;
    }
    if (durationHours < 1) {
      setError("Competition duration must be at least 1 hour. Please extend the end date & time.");
      return;
    }
    if (durationHours > maxHours) {
      setError(`Your scheduled event duration (${formatDuration(durationHours)}) exceeds the ${selectedPlan.toUpperCase()} plan limit of ${maxHours} hours. Please adjust the timeline or upgrade your plan.`);
      return;
    }
    if (selectedPlan !== "basic" && slug && !slugStatus.available) {
      setError("Please choose an available custom subdomain slug");
      return;
    }

    setStep(3);
  };

  const handleCreateCTF = async () => {
    setError(null);
    if (!title.trim()) {
      setError("Competition title is required");
      return;
    }
    if (!organizerEmail.trim() || !organizerEmail.includes("@")) {
      setError("A valid organizer email address is required to receive verification and Organizer credentials");
      return;
    }
    if (!startTime || !endTime) {
      setError("Start time and end time are required");
      return;
    }

    const now = new Date();
    const chosenStart = new Date(startTime);
    if (chosenStart < new Date(now.getTime() - 2 * 60 * 1000)) {
      setError("Competition start time cannot be in the past. Please select the current or a future time.");
      return;
    }
    if (new Date(endTime) <= chosenStart) {
      setError("End time must be strictly after the start time.");
      return;
    }
    if (durationHours < 1) {
      setError("Competition duration must be at least 1 hour.");
      return;
    }
    if (durationHours > maxHours) {
      setError(`Your scheduled event duration (${formatDuration(durationHours)}) exceeds the ${selectedPlan.toUpperCase()} plan limit of ${maxHours} hours.`);
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        title,
        description,
        plan: selectedPlan,
        slug: selectedPlan !== "basic" && slug ? slug : undefined,
        startTime: new Date(startTime).toISOString(),
        endTime: new Date(endTime).toISOString(),
        teamBased,
        maxTeamSize,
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
      setSubmittedComp(comp);
      setIsSubmitted(true);
      toast.success("Tournament application received! Verification email sent.");
    } catch (err: any) {
      const serverMsg = err.response?.data?.message || err.message;
      setError(serverMsg || "Failed to submit competition application. Please check your inputs.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!submittedComp?.id && !organizerEmail) return;
    setResendingEmail(true);
    try {
      await apiClient.post("/api/competitions/resend-verification", {
        competitionId: submittedComp?.id,
        email: organizerEmail,
      });
      toast.success("A fresh verification link has been sent to your email!");
    } catch (err: any) {
      toast.error(err.response?.data?.message || "Failed to resend verification link.");
    } finally {
      setResendingEmail(false);
    }
  };

  const steps = [
    { num: 1, label: "Plan" },
    { num: 2, label: "Details" },
    { num: 3, label: "Rules & review" },
  ] as const;

  const onPlanKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let target = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") target = (index + 1) % PLANS.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") target = (index - 1 + PLANS.length) % PLANS.length;
    if (target < 0) return;
    e.preventDefault();
    setSelectedPlan(PLANS[target].id);
    (e.currentTarget.parentElement?.children[target] as HTMLElement | undefined)?.focus();
  };

  const durationOutOfRange = durationHours < 1 || durationHours > maxHours;
  const formatWhen = (v: string) => (v ? new Date(v).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—");
  const choiceClass = (selected: boolean) =>
    cn(
      "flex w-full flex-col items-start rounded-md border px-3.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
      selected ? "border-signal bg-signal/[0.06]" : "border-line-strong bg-canvas hover:border-fg-3/60"
    );

  return (
    <PageFrame>
      <Navbar />

      <main className="flex-1 py-8 sm:py-10">
        <Container>
          {isSubmitted ? (
            <div className="mx-auto max-w-[640px]">
              <Panel>
                <div className="border-b border-line px-6 py-6">
                  <Mail size={22} aria-hidden="true" className="text-signal" />
                  <h1 className="mt-4 text-xl font-semibold text-fg">Check your email to confirm the request</h1>
                  <p className="mt-2 text-sm leading-relaxed text-fg-2">
                    We sent a verification link to <span className="text-fg">{organizerEmail}</span>. Your request goes to review only after you open it.
                  </p>
                </div>

                <div className="border-b border-line px-6 py-5">
                  <KeyValue
                    items={[
                      { label: "Competition", value: title },
                      { label: "Plan", value: <span className="capitalize">{selectedPlan}</span> },
                      ...(slug ? [{ label: "Address", value: `${slug}.exoquest.dev`, mono: true }] : []),
                      { label: "Organizer", value: `${organizerName || "Tournament Host"} (${organizerEmail})` },
                    ]}
                  />
                </div>

                <div className="border-b border-line px-6 py-5">
                  <h2 className="text-sm font-semibold text-fg">What happens next</h2>
                  <ol className="mt-3 space-y-3">
                    {[
                      ["Verify your email", "Open the link we just sent. This is the step you’re on."],
                      ["Platform review", "Once verified, the platform team reviews the request."],
                      ["Console access", "After approval, we email your organizer credentials and a one-click sign-in link."],
                    ].map(([head, body], i) => (
                      <li key={head} className="flex gap-3">
                        <span
                          className={cn(
                            "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs",
                            i === 0 ? "border-signal text-signal" : "border-line-strong text-fg-3"
                          )}
                        >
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

                <div className="flex flex-col gap-2 px-6 py-4 sm:flex-row">
                  <Button
                    variant="secondary"
                    onClick={handleResendVerification}
                    isLoading={resendingEmail}
                    leftIcon={<RefreshCw size={14} aria-hidden="true" />}
                  >
                    {resendingEmail ? "Sending…" : "Resend verification email"}
                  </Button>
                  <Link href="/competitions" className={buttonClasses("ghost")}>
                    Go to the arena
                  </Link>
                </div>
              </Panel>
            </div>
          ) : (
            <div className={cn("mx-auto", step === 1 ? "max-w-[1040px]" : "max-w-[720px]")}>
              <PageHeader
                title="Request a competition"
                description="Pick a plan, describe the event and set the rules. We verify your email, then the platform team reviews the request before it goes live."
              />

              {/* Stepper */}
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
                          {isCompleted && <span className="sr-only">(done)</span>}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </nav>

              {/* ─── Step 1: Plan ─── */}
              {step === 1 && (
                <section aria-labelledby="step1-title" className="mt-6">
                  <h2 id="step1-title" className="sr-only">
                    Choose a plan
                  </h2>
                  <div role="radiogroup" aria-label="Plan" className="grid gap-3 md:grid-cols-3">
                    {PLANS.map((plan, idx) => {
                      const isSelected = selectedPlan === plan.id;
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          tabIndex={isSelected ? 0 : -1}
                          onClick={() => setSelectedPlan(plan.id)}
                          onKeyDown={(e) => onPlanKeyDown(e, idx)}
                          className={cn(
                            "flex flex-col rounded-lg border p-5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal",
                            isSelected ? "border-signal bg-signal/[0.04]" : "border-line bg-surface hover:border-line-strong"
                          )}
                        >
                          <div className="flex w-full items-start justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-base font-semibold text-fg">{plan.name}</span>
                                {plan.badge && <Badge tone="signal">Recommended</Badge>}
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
                            <span className={cn("text-2xl font-medium text-fg", /\d/.test(plan.price) && "font-mono tabular-nums")}>{plan.price}</span>
                            {plan.period && <span className="text-sm text-fg-3">per event</span>}
                          </p>

                          <ul className="mt-4 space-y-2">
                            {plan.features.map((f, i) => (
                              <li key={i} className="flex items-start gap-2 text-sm leading-snug text-fg-2">
                                <Check size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-fg-3" />
                                <span>{f}</span>
                              </li>
                            ))}
                          </ul>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-6 flex justify-end">
                    <Button onClick={() => setStep(2)} rightIcon={<ArrowRight size={16} aria-hidden="true" />}>
                      Continue to event details
                    </Button>
                  </div>
                </section>
              )}

              {/* ─── Step 2: Event details ─── */}
              {step === 2 && (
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

                        {selectedPlan === "basic" ? (
                          <div className="rounded-md border border-line bg-canvas px-3.5 py-3">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="flex min-w-0 gap-2.5">
                                <Lock size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-fg-3" />
                                <div className="min-w-0">
                                  <p className="text-label font-medium text-fg">Custom address is not included in Basic</p>
                                  <p className="mt-0.5 break-words font-mono text-xs text-fg-3">
                                    localhost:3002/competitions/{slug || "slug"}
                                  </p>
                                </div>
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setUpgradeModal({ open: true, targetPlan: "pro", featureName: "Custom Dedicated Subdomain (.exoquest.dev)" })}
                              >
                                Compare with Pro
                              </Button>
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
                        {selectedPlan !== "basic" && (slugStatus.checking || slugStatus.available) && (
                          <p className="-mt-2 flex items-center gap-1.5 text-xs" aria-live="polite">
                            {slugStatus.checking ? (
                              <span className="text-fg-3">Checking availability…</span>
                            ) : (
                              <span className="flex items-center gap-1.5 text-ok">
                                <Check size={12} aria-hidden="true" />
                                {slugStatus.message || "Available"}
                              </span>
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

                      <FieldGroup title="Schedule" description={`The ${selectedPlan} plan allows events of 1 to ${maxHours} hours.`}>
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
                                  if (!endTime || new Date(endTime) < startDate) {
                                    setEndTime(minEndIso);
                                  }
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
                              {durationHours > maxHours && <span className="text-bad"> · {selectedPlan} allows up to {maxHours}h</span>}
                            </span>
                            {durationHours > maxHours && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setUpgradeModal({ open: true, targetPlan: selectedPlan === "basic" ? "pro" : "enterprise", featureName: "Extended Event Duration" })}
                              >
                                See longer plans
                              </Button>
                            )}
                          </div>
                        )}
                      </FieldGroup>

                      <FieldGroup title="Organizer" description="We send the verification link here and, after approval, your console access.">
                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field label="Full name">
                            <Input
                              type="text"
                              placeholder="e.g. Alex Mercer"
                              value={organizerName}
                              onChange={(e) => setOrganizerName(e.target.value)}
                              autoComplete="name"
                            />
                          </Field>
                          <Field label="Email" required>
                            <Input
                              type="email"
                              placeholder="e.g. alex@university.edu"
                              value={organizerEmail}
                              onChange={(e) => setOrganizerEmail(e.target.value)}
                              autoComplete="email"
                            />
                          </Field>
                          <Field label="Organization">
                            <Input
                              type="text"
                              placeholder="e.g. Cyber Defense Club"
                              value={organization}
                              onChange={(e) => setOrganization(e.target.value)}
                              autoComplete="organization"
                            />
                          </Field>
                          <Field label="Discord or phone">
                            <Input
                              type="text"
                              placeholder="e.g. @mercer#1337"
                              value={contactPhone}
                              onChange={(e) => setContactPhone(e.target.value)}
                            />
                          </Field>
                        </div>
                      </FieldGroup>
                    </div>

                    <div className="space-y-3 border-t border-line px-5 py-4 sm:px-6">
                      {error && (
                        <InlineAlert tone="bad" live>
                          {error}
                        </InlineAlert>
                      )}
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

              {/* ─── Step 3: Rules and review ─── */}
              {step === 3 && (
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
                          <Field label="Maximum team size" hint="Between 2 and 20 players." className="max-w-[200px]">
                            <Input
                              type="number"
                              min={2}
                              max={20}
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
                              onClick={() => setVisibility(v.id as any)}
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
                              { label: "Plan", value: <span className="capitalize">{selectedPlan}</span> },
                              { label: "Title", value: title || "—" },
                              ...(selectedPlan !== "basic" && slug ? [{ label: "Address", value: `${slug}.exoquest.dev`, mono: true }] : []),
                              { label: "Starts", value: formatWhen(startTime), mono: true },
                              { label: "Ends", value: formatWhen(endTime), mono: true },
                              { label: "Format", value: teamBased ? `Teams of up to ${maxTeamSize}` : "Individual" },
                              { label: "Verification email", value: organizerEmail || "—" },
                            ]}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3 border-t border-line px-5 py-4 sm:px-6">
                      {error && (
                        <InlineAlert tone="bad" live>
                          {error}
                        </InlineAlert>
                      )}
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
            </div>
          )}
        </Container>
      </main>

      <UpgradePlanModal
        isOpen={upgradeModal.open}
        onClose={() => setUpgradeModal({ open: false })}
        targetPlan={upgradeModal.targetPlan}
        featureName={upgradeModal.featureName}
        onUpgrade={(plan) => {
          setSelectedPlan(plan);
          setStep(1);
        }}
      />

      <Footer />
    </PageFrame>
  );
}
