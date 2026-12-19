"use client";

import React, { useState, useEffect } from "react";
import { cn } from "@/shared/lib/cn";
import { Shield, Clock, AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/shared/components/ui/Button";

interface RateLimitError {
  error: "rate_limit";
  code: string;
  message: string;
  retryAfterSecs: number;
  supportUrl?: string;
}

interface RateLimitedScreenProps {
  error: RateLimitError | null;
  onRetry?: () => void;
  className?: string;
}

const codeMessages: Record<string, { title: string; subtitle: string; icon: React.ReactNode }> = {
  USER_RATE_LIMIT: {
    title: "You're Moving Too Fast",
    subtitle: "You've reached your personal request limit. Take a breath — ExoQuest will be ready for you again shortly.",
    icon: <Clock className="w-8 h-8 text-[var(--color-warning)]" />,
  },
  ANON_RATE_LIMIT: {
    title: "Network Rate Limit",
    subtitle:
      "Too many requests from your network. Signing in gives you a higher personal limit that is independent of other users on your network.",
    icon: <AlertTriangle className="w-8 h-8 text-[var(--color-warning)]" />,
  },
  GLOBAL_IP_LIMIT: {
    title: "High Traffic Detected",
    subtitle:
      "Your network is generating an unusually high volume of traffic. This is a temporary restriction — individual users are not affected.",
    icon: <Shield className="w-8 h-8 text-[var(--color-danger)]" />,
  },
  COOLDOWN: {
    title: "Temporary Cooldown",
    subtitle:
      "Our system has detected unusual activity and applied a brief cooling period. This is automatic and will resolve shortly.",
    icon: <Clock className="w-8 h-8 text-[var(--color-secondary)]" />,
  },
  IP_TEMPORARILY_RESTRICTED: {
    title: "Network Temporarily Restricted",
    subtitle:
      "Repeated unusual activity from your network has triggered a temporary restriction. This is NOT a permanent ban and will lift automatically.",
    icon: <Shield className="w-8 h-8 text-[var(--color-danger)]" />,
  },
};

const defaultCodeMessage = {
  title: "Too Many Requests",
  subtitle: "You've reached a rate limit. Please wait before trying again.",
  icon: <Clock className="w-8 h-8 text-[var(--color-warning)]" />,
};

function formatCountdown(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  if (m > 0) return `${m}m ${s.toString().padStart(2, "0")}s`;
  return `${s}s`;
}

export function RateLimitedScreen({ error, onRetry, className }: RateLimitedScreenProps) {
  const [countdown, setCountdown] = useState<number>(error?.retryAfterSecs ?? 0);
  const [canRetry, setCanRetry] = useState(false);

  useEffect(() => {
    if (!error?.retryAfterSecs) {
      setCanRetry(true);
      return;
    }
    setCountdown(error.retryAfterSecs);
    setCanRetry(false);

    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setCanRetry(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [error]);

  if (!error) return null;

  const { title, subtitle, icon } =
    codeMessages[error.code] ?? defaultCodeMessage;

  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center min-h-[400px] p-12 text-center overflow-hidden",
        "rounded-[var(--radius-xl)] border border-[var(--color-card-border)] bg-[var(--color-card)]",
        className
      )}
      role="alert"
      aria-live="polite"
    >
      {/* Background radial glow */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-[var(--color-warning)]/10 via-transparent to-transparent pointer-events-none" />

      {/* Icon */}
      <div className="relative mb-6 flex h-20 w-20 items-center justify-center rounded-[var(--radius-xl)] border border-[var(--color-glass-border)] bg-[var(--color-glass)] backdrop-blur-md">
        {icon}
      </div>

      {/* Title */}
      <h2 className="relative text-2xl font-bold text-white tracking-tight mb-3">
        {title}
      </h2>

      {/* Subtitle */}
      <p className="relative text-sm text-[var(--color-muted)] max-w-md mb-6 leading-relaxed">
        {subtitle}
      </p>

      {/* Countdown */}
      {countdown > 0 && (
        <div className="relative mb-6 flex items-center gap-2 rounded-full border border-[var(--color-card-border)] bg-[var(--color-glass)] px-5 py-2.5">
          <Clock className="w-4 h-4 text-[var(--color-muted)]" />
          <span className="text-sm text-white font-mono font-semibold">
            {formatCountdown(countdown)}
          </span>
          <span className="text-sm text-[var(--color-muted)]">remaining</span>
        </div>
      )}

      {/* Actions */}
      <div className="relative flex flex-col sm:flex-row gap-3">
        {canRetry && onRetry && (
          <Button
            variant="primary"
            leftIcon={<RefreshCw className="w-4 h-4" />}
            onClick={onRetry}
          >
            Try Again
          </Button>
        )}

        {error.supportUrl && (
          <Button
            variant="outline"
            onClick={() => window.open(error.supportUrl, "_blank")}
          >
            Contact Support
          </Button>
        )}
      </div>

      {/* Technical info (collapsed, for debugging) */}
      <details className="relative mt-6 cursor-pointer">
        <summary className="text-xs text-[var(--color-muted)] opacity-60 hover:opacity-100 transition-opacity select-none">
          Error details
        </summary>
        <pre className="mt-2 text-left text-xs text-[var(--color-muted)] bg-black/30 rounded-lg p-3 font-mono">
          {JSON.stringify({ code: error.code, retryAfterSecs: error.retryAfterSecs }, null, 2)}
        </pre>
      </details>
    </div>
  );
}

/**
 * Hook to parse API error responses and identify rate limit errors.
 * Usage: const { rateLimitError, clearRateLimitError } = useRateLimitError();
 */
export function useRateLimitError() {
  const [rateLimitError, setRateLimitError] = useState<RateLimitError | null>(null);

  const handleApiError = (err: unknown) => {
    if (
      typeof err === "object" &&
      err !== null &&
      "error" in err &&
      (err as RateLimitError).error === "rate_limit"
    ) {
      setRateLimitError(err as RateLimitError);
      return true;
    }
    return false;
  };

  const clearRateLimitError = () => setRateLimitError(null);

  return { rateLimitError, handleApiError, clearRateLimitError };
}

export type { RateLimitError };
