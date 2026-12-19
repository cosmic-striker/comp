"use client";

import React, { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[ExoQuest Global Error]:", error);
  }, [error]);

  const styles = `
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      height: 100%;
      background: #08090d;
      color: #f1f5f9;
      font-family: 'Space Grotesk', system-ui, -apple-system, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .ge-page {
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 2.5rem 1.25rem;
    }
    .ge-card {
      position: relative;
      width: 100%;
      max-width: 620px;
      background: #0c0e14;
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 20px;
      padding: 2.75rem 2.5rem;
      overflow: hidden;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
    }
    .ge-top-border {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 3px;
      background: #06b6d4;
    }
    .ge-circuit {
      position: absolute;
      top: 1.5rem;
      right: 1.75rem;
      opacity: 0.22;
      pointer-events: none;
      width: 105px;
      height: 105px;
      color: #06b6d4;
    }
    .ge-error-code-wrapper {
      display: flex;
      align-items: center;
      gap: 1rem;
      margin-bottom: 1.5rem;
    }
    .ge-error-code {
      font-family: 'JetBrains Mono', monospace;
      font-size: clamp(3.75rem, 11vw, 5.25rem);
      font-weight: 700;
      line-height: 1;
      letter-spacing: -0.04em;
      color: #06b6d4;
      user-select: none;
    }
    .ge-divider {
      display: flex;
      flex-direction: column;
      gap: 6px;
      flex-shrink: 0;
    }
    .ge-divider span {
      display: block;
      height: 2px;
      border-radius: 2px;
    }
    .ge-divider span:nth-child(1) { background: #06b6d4; opacity: 0.85; width: 22px; }
    .ge-divider span:nth-child(2) { background: #22d3ee; opacity: 0.6; width: 14px; }
    .ge-divider span:nth-child(3) { background: rgba(255, 255, 255, 0.12); width: 30px; }
    .ge-error-label {
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
    }
    .ge-error-label-tag {
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.65rem;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #06b6d4;
    }
    .ge-error-label-text {
      font-size: 0.85rem;
      font-weight: 500;
      color: #8b949e;
      white-space: nowrap;
    }
    .ge-heading {
      font-size: clamp(1.4rem, 4vw, 1.85rem);
      font-weight: 700;
      letter-spacing: -0.025em;
      line-height: 1.25;
      color: #f1f5f9;
      margin-bottom: 0.75rem;
    }
    .ge-heading span {
      color: #06b6d4;
    }
    .ge-body {
      font-size: 0.95rem;
      line-height: 1.65;
      color: #8b949e;
      margin-bottom: 2rem;
      max-width: 520px;
    }
    .ge-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-bottom: 1.75rem;
    }
    .ge-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      font-family: 'Space Grotesk', system-ui, sans-serif;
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
    .ge-btn-primary {
      background: #06b6d4;
      color: #08090d;
    }
    .ge-btn-primary:hover {
      background: #22d3ee;
      transform: translateY(-1px);
    }
    .ge-btn-primary:active { transform: translateY(0); }
    .ge-btn-secondary {
      background: #161b22;
      color: #f1f5f9;
      border-color: rgba(255, 255, 255, 0.1);
    }
    .ge-btn-secondary:hover {
      background: rgba(255, 255, 255, 0.05);
      border-color: rgba(255, 255, 255, 0.2);
      transform: translateY(-1px);
    }
    .ge-btn-secondary:active { transform: translateY(0); }
    .ge-footer-links {
      display: flex;
      align-items: center;
      padding-top: 1.25rem;
      border-top: 1px solid rgba(255, 255, 255, 0.06);
    }
    .ge-footer-links a {
      font-size: 0.825rem;
      color: #8b949e;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      transition: color 0.18s ease;
    }
    .ge-footer-links a:hover {
      color: #f1f5f9;
    }
    @media (max-width: 540px) {
      .ge-card { padding: 2rem 1.25rem; border-radius: 16px; }
      .ge-actions { flex-direction: column; }
      .ge-btn { width: 100%; }
      .ge-error-code-wrapper { gap: 0.75rem; }
    }
  `;

  return (
    <html lang="en">
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="theme-color" content="#08090d" />
        <title>500 — System Anomaly | ExoQuest</title>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@700&display=swap" rel="stylesheet" />
        <style dangerouslySetInnerHTML={{ __html: styles }} />
      </head>
      <body>
        <main className="ge-page">
          <article className="ge-card" aria-labelledby="ge-error-heading">
            <div className="ge-top-border" aria-hidden="true" />

            {/* Circuit SVG Watermark */}
            <svg className="ge-circuit" viewBox="0 0 100 100" fill="none" aria-hidden="true">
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
            <div className="ge-error-code-wrapper" aria-hidden="true">
              <div className="ge-error-code">500</div>
              <div className="ge-divider">
                <span /><span /><span />
              </div>
              <div className="ge-error-label">
                <span className="ge-error-label-tag">STATUS</span>
                <span className="ge-error-label-text">Internal Server Error</span>
              </div>
            </div>

            <h1 className="ge-heading" id="ge-error-heading">
              System Anomaly <span>Detected</span>
            </h1>
            <p className="ge-body">
              Our servers hit an unexpected fault while processing your request.
              Your progress and account data are safe — please try again shortly.
            </p>

            <div className="ge-actions">
              <button
                type="button"
                className="ge-btn ge-btn-primary"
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
                className="ge-btn ge-btn-secondary"
                href="/competitions"
                aria-label="Back to Competitions"
              >
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                  <path d="M7 1L1 6h2v6h3V9h2v3h3V6h2L7 1Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                </svg>
                Back to Competitions
              </a>
            </div>

            <div className="ge-footer-links">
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
        </main>
      </body>
    </html>
  );
}
