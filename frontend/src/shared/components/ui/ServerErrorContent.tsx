"use client";

import React from "react";

interface ServerErrorContentProps {
  error?: Error & { digest?: string };
  reset: () => void;
  backHref?: string;
  backLabel?: string;
}

export function ServerErrorContent({
  error,
  reset,
  backHref = "/competitions",
  backLabel = "Back to Competitions",
}: ServerErrorContentProps) {
  return (
    <div
      className="exo-error-root"
      style={{ position: "relative", width: "100%", maxWidth: 620 }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@700&display=swap');

        .exo-error-root .exo-card {
          position: relative;
          width: 100%;
          background: #0c0e14;
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 20px;
          padding: 2.75rem 2.5rem;
          overflow: hidden;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
          font-family: var(--font-sans, 'Space Grotesk', system-ui, sans-serif);
        }

        .exo-error-root .exo-top-border {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3px;
          background: #06b6d4;
        }

        .exo-error-root .exo-circuit {
          position: absolute;
          top: 1.5rem;
          right: 1.75rem;
          opacity: 0.22;
          pointer-events: none;
          width: 105px;
          height: 105px;
          color: #06b6d4;
        }

        .exo-error-root .exo-error-code-wrapper {
          display: flex;
          align-items: center;
          gap: 1rem;
          margin-bottom: 1.5rem;
        }

        .exo-error-root .exo-error-code {
          font-family: 'JetBrains Mono', monospace;
          font-size: clamp(3.75rem, 11vw, 5.25rem);
          font-weight: 700;
          line-height: 1;
          letter-spacing: -0.04em;
          color: #06b6d4;
          user-select: none;
        }

        .exo-error-root .exo-divider {
          display: flex;
          flex-direction: column;
          gap: 6px;
          flex-shrink: 0;
        }
        .exo-error-root .exo-divider-line {
          display: block;
          height: 2px;
          border-radius: 2px;
        }
        .exo-error-root .exo-divider-line:nth-child(1) { background: #06b6d4; opacity: 0.85; width: 22px; }
        .exo-error-root .exo-divider-line:nth-child(2) { background: #22d3ee; opacity: 0.6; width: 14px; }
        .exo-error-root .exo-divider-line:nth-child(3) { background: rgba(255, 255, 255, 0.12); width: 30px; }

        .exo-error-root .exo-error-label {
          display: flex;
          flex-direction: column;
          gap: 0.2rem;
        }
        .exo-error-root .exo-error-label-tag {
          font-family: 'JetBrains Mono', monospace;
          font-size: 0.65rem;
          font-weight: 700;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: #06b6d4;
        }
        .exo-error-root .exo-error-label-text {
          font-size: 0.85rem;
          font-weight: 500;
          color: #8b949e;
          white-space: nowrap;
        }

        .exo-error-root .exo-heading {
          font-size: clamp(1.4rem, 4vw, 1.85rem);
          font-weight: 700;
          letter-spacing: -0.025em;
          line-height: 1.25;
          color: #f1f5f9;
          margin-bottom: 0.75rem;
        }
        .exo-error-root .exo-heading span {
          color: #06b6d4;
        }

        .exo-error-root .exo-body-text {
          font-size: 0.95rem;
          line-height: 1.65;
          color: #8b949e;
          margin-bottom: 2rem;
          max-width: 520px;
        }

        .exo-error-root .exo-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 0.75rem;
          margin-bottom: 1.75rem;
        }

        .exo-error-root .exo-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 0.5rem;
          font-family: var(--font-sans, 'Space Grotesk', system-ui, sans-serif);
          font-size: 0.875rem;
          font-weight: 600;
          letter-spacing: -0.01em;
          border-radius: 10px;
          padding: 0.7rem 1.4rem;
          cursor: pointer;
          transition: background-color 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
          text-decoration: none;
          white-space: nowrap;
          border: 1px solid transparent;
        }

        .exo-error-root .exo-btn-primary {
          background: #06b6d4;
          color: #08090d;
        }
        .exo-error-root .exo-btn-primary:hover {
          background: #22d3ee;
          transform: translateY(-1px);
        }
        .exo-error-root .exo-btn-primary:active { transform: translateY(0); }

        .exo-error-root .exo-btn-secondary {
          background: #161b22;
          color: #f1f5f9;
          border-color: rgba(255, 255, 255, 0.1);
        }
        .exo-error-root .exo-btn-secondary:hover {
          background: rgba(255, 255, 255, 0.05);
          border-color: rgba(255, 255, 255, 0.2);
          transform: translateY(-1px);
        }
        .exo-error-root .exo-btn-secondary:active { transform: translateY(0); }

        .exo-error-root .exo-footer-links {
          display: flex;
          align-items: center;
          padding-top: 1.25rem;
          border-top: 1px solid rgba(255, 255, 255, 0.06);
        }

        .exo-error-root .exo-footer-links a {
          font-size: 0.825rem;
          color: #8b949e;
          text-decoration: none;
          display: inline-flex;
          align-items: center;
          gap: 0.4rem;
          transition: color 0.18s ease;
        }
        .exo-error-root .exo-footer-links a:hover {
          color: #f1f5f9;
        }

        @media (max-width: 540px) {
          .exo-error-root .exo-card { padding: 2rem 1.25rem; border-radius: 16px; }
          .exo-error-root .exo-actions { flex-direction: column; }
          .exo-error-root .exo-btn { width: 100%; }
          .exo-error-root .exo-error-code-wrapper { gap: 0.75rem; }
        }
      `}</style>

      <article className="exo-card" aria-labelledby="exo-error-heading">
        <div className="exo-top-border" aria-hidden="true" />

        {/* Circuit SVG Watermark */}
        <svg className="exo-circuit" viewBox="0 0 100 100" fill="none" aria-hidden="true">
          <rect x="10" y="10" width="80" height="80" rx="4" stroke="currentColor" strokeWidth="1.5" />
          <line x1="10" y1="35" x2="30" y2="35" stroke="currentColor" strokeWidth="1.5" />
          <line x1="30" y1="35" x2="30" y2="55" stroke="currentColor" strokeWidth="1.5" />
          <line x1="30" y1="55" x2="50" y2="55" stroke="currentColor" strokeWidth="1.5" />
          <line x1="70" y1="50" x2="90" y2="50" stroke="currentColor" strokeWidth="1.5" />
          <line x1="70" y1="50" x2="70" y2="30" stroke="currentColor" strokeWidth="1.5" />
          <line x1="70" y1="30" x2="50" y2="30" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="30" cy="35" r="3" fill="currentColor" />
          <circle cx="30" cy="55" r="3" fill="currentColor" />
          <circle cx="70" cy="50" r="3" fill="currentColor" />
          <circle cx="70" cy="30" r="3" fill="currentColor" />
          <rect x="44" y="24" width="12" height="12" rx="2" fill="currentColor" opacity="0.5" />
          <rect x="44" y="49" width="12" height="12" rx="2" fill="currentColor" opacity="0.5" />
        </svg>

        {/* Error Code + Label */}
        <div className="exo-error-code-wrapper" aria-hidden="true">
          <div className="exo-error-code">500</div>
          <div className="exo-divider">
            <span className="exo-divider-line" />
            <span className="exo-divider-line" />
            <span className="exo-divider-line" />
          </div>
          <div className="exo-error-label">
            <span className="exo-error-label-tag">STATUS</span>
            <span className="exo-error-label-text">Internal Server Error</span>
          </div>
        </div>

        <h1 className="exo-heading" id="exo-error-heading">
          System Anomaly <span>Detected</span>
        </h1>
        <p className="exo-body-text">
          Our servers hit an unexpected fault while processing your request.
          Your progress and account data are safe — please try again shortly.
        </p>

        <div className="exo-actions">
          <button
            type="button"
            className="exo-btn exo-btn-primary"
            onClick={() => reset()}
            aria-label="Try again"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M1.5 7A5.5 5.5 0 0 1 12 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              <path d="M12.5 7A5.5 5.5 0 0 1 2 9.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              <polyline points="10,2 12,4.5 9.5,5.5" fill="currentColor" />
              <polyline points="4,11.5 2,9.5 4.5,8.5" fill="currentColor" />
            </svg>
            Try Again
          </button>
          <a
            className="exo-btn exo-btn-secondary"
            href={backHref}
            aria-label={backLabel}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M7 1L1 6h2v6h3V9h2v3h3V6h2L7 1Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
            {backLabel}
          </a>
        </div>

        <div className="exo-footer-links">
          <a href="/support" aria-label="Contact ExoQuest support">
            <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.3" />
              <path d="M7 9V7.5c0-.8.6-1.5 1.3-1.9a2 2 0 1 0-2.8-1.3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              <circle cx="7" cy="10.5" r="0.6" fill="currentColor" />
            </svg>
            Contact Support
          </a>
        </div>
      </article>
    </div>
  );
}
