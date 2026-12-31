"use client";

import { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import { verificationDestination } from "@/shared/lib/hostFlow";
import { Navbar } from "@/shared/components/layout/Navbar";
import { Footer } from "@/shared/components/layout/Footer";
import { PageFrame } from "@/shared/components/console/PageFrame";
import { Button, buttonClasses } from "@/shared/components/console/Button";
import { Badge, humanize, toneFor } from "@/shared/components/console/Badge";
import { KeyValue } from "@/shared/components/console/States";

function VerifyContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [loading, setLoading] = useState(true);
  const [success, setSuccess] = useState(false);
  const [competition, setCompetition] = useState<any>(null);
  const [hostToken, setHostToken] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(5);
  const [autoRedirectPaused, setAutoRedirectPaused] = useState(false);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      setErrorMsg("No verification token was provided in the link. Please check your email.");
      return;
    }

    let isMounted = true;
    const verifyToken = async () => {
      try {
        const res = await apiClient.post("/api/competitions/verify-email-token", { token });
        if (isMounted) {
          setSuccess(true);
          setCompetition(res.data?.competition || null);
          setHostToken(res.data?.hostToken || "");
        }
      } catch (err: any) {
        if (isMounted) {
          setErrorMsg(err.response?.data?.message || err.message || "Failed to verify tournament application. The link may have expired or is invalid.");
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    verifyToken();
    return () => {
      isMounted = false;
    };
  }, [token]);

  const statusHref = competition?.id ? verificationDestination(competition.id, hostToken) : "/host";

  // 5-second auto redirect to the host request status page when verified.
  useEffect(() => {
    if (!success || autoRedirectPaused) return;

    if (countdown <= 0) {
      router.push(statusHref);
      return;
    }

    const timer = setInterval(() => {
      setCountdown((prev) => prev - 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [success, countdown, autoRedirectPaused, router, statusHref]);

  if (loading) {
    return (
      <div role="status" className="rounded-lg border border-line bg-surface px-6 py-10 text-center">
        <Loader2 size={20} aria-hidden="true" className="mx-auto animate-spin text-fg-2" />
        <h1 className="mt-4 text-base font-semibold text-fg">Verifying your request</h1>
        <p className="mt-1 text-sm text-fg-2">Checking the link from your email.</p>
      </div>
    );
  }

  if (success) {
    return (
      <div className="rounded-lg border border-line bg-surface">
        <div className="border-b border-line px-6 py-6">
          <CheckCircle2 size={22} aria-hidden="true" className="text-ok" />
          <h1 className="mt-4 text-xl font-semibold text-fg">Email verified. Your request is in review.</h1>
          <p className="mt-2 text-sm leading-relaxed text-fg-2">
            We sent your request to the platform team. You can follow review and payment status on your host page; a verification
            email is not required again. Updates are also sent to <span className="text-fg">{competition?.organizerEmail || "your email"}</span>.
          </p>
        </div>

        {competition && (
          <div className="border-b border-line px-6 py-5">
            <KeyValue
              items={[
                { label: "Competition", value: competition.title },
                { label: "Plan", value: <span className="capitalize">{competition.plan}</span> },
                { label: "Address", value: `${competition.slug}.exoquest.dev`, mono: true },
                { label: "Organizer", value: competition.organizerName || competition.organizerEmail },
                {
                  label: "Review",
                  value: (
                    <Badge tone={toneFor(competition.approvalStatus || "pending")}>
                      {competition.approvalStatus ? humanize(competition.approvalStatus) : "Pending approval"}
                    </Badge>
                  ),
                },
              ]}
            />
          </div>
        )}

        <div className="px-6 py-5">
          {!autoRedirectPaused && (
            <div className="mb-4">
              <p className="text-sm text-fg-2" aria-live="polite">
                Going to your request status page in <span className="font-mono tabular-nums text-fg">{countdown}s</span>
              </p>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-highlight" aria-hidden="true">
                <div className="h-full bg-signal transition-[width] duration-1000 ease-linear" style={{ width: `${(countdown / 5) * 100}%` }} />
              </div>
            </div>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button onClick={() => router.push(statusHref)}>View request status now</Button>
            {!autoRedirectPaused && (
              <Button variant="ghost" onClick={() => setAutoRedirectPaused(true)}>
                Stay on this page
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-line bg-surface">
      <div className="px-6 py-6">
        <XCircle size={22} aria-hidden="true" className="text-bad" />
        <h1 className="mt-4 text-xl font-semibold text-fg">We couldn’t verify this request</h1>
        <p className="mt-2 text-sm leading-relaxed text-fg-2" role="alert">
          {errorMsg}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-fg-2">
          Links expire after a while. Submit the request again and we’ll send a new one.
        </p>
      </div>
      <div className="flex flex-col gap-2 border-t border-line px-6 py-4 sm:flex-row">
        <Link href="/host" className={buttonClasses("primary")}>
          Submit a new request
        </Link>
        <Link href="/competitions" className={buttonClasses("ghost")}>
          Go to the arena
        </Link>
      </div>
    </div>
  );
}

export default function VerifyCompetitionRequestPage() {
  return (
    <PageFrame>
      <Navbar />
      <main className="mx-auto flex w-full max-w-[520px] flex-1 items-start px-4 pb-16 pt-12 sm:items-center sm:pt-0">
        <div className="w-full">
          <Suspense
            fallback={
              <div role="status" className="rounded-lg border border-line bg-surface px-6 py-10 text-center text-sm text-fg-2">
                Loading…
              </div>
            }
          >
            <VerifyContent />
          </Suspense>
        </div>
      </main>
      <Footer />
    </PageFrame>
  );
}
