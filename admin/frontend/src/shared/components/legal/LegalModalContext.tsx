"use client";

import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from "react";
import { useOverlay } from "../ui/Dialog";
import { FileText, ShieldCheck, RefreshCw, X, ArrowLeft } from "lucide-react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { TERMS_AND_CONDITIONS_TEXT, PRIVACY_POLICY_TEXT, REFUND_POLICY_TEXT } from "@/shared/constants/legalDocs";

type LegalType = "terms" | "privacy" | "refund" | null;

interface LegalModalContextType {
  activeModal: LegalType;
  openTerms: () => void;
  openPrivacy: () => void;
  openRefund: () => void;
  closeModal: () => void;
}

const LegalModalContext = createContext<LegalModalContextType>({
  activeModal: null,
  openTerms: () => { },
  openPrivacy: () => { },
  openRefund: () => { },
  closeModal: () => { },
});

export const useLegalModal = () => useContext(LegalModalContext);

export function LegalModalProvider({ children }: { children: ReactNode }) {
  const [activeModal, setActiveModal] = useState<LegalType>(null);

  const openTerms = () => setActiveModal("terms");
  const openPrivacy = () => setActiveModal("privacy");
  const openRefund = () => setActiveModal("refund");
  const closeModal = () => setActiveModal(null);

  // Prevent background scroll when modal is open
  useEffect(() => {
    if (activeModal) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [activeModal]);

  // Focus trap + focus restore for the legal reader
  const legalPanelRef = useRef<HTMLDivElement>(null);
  useOverlay(!!activeModal, () => setActiveModal(null), legalPanelRef);

  // ESC key listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && activeModal) {
        closeModal();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeModal]);

  const getTitle = () => {
    switch (activeModal) {
      case "terms": return "Terms Of Services";
      case "privacy": return "Privacy Policy";
      case "refund": return "Refund and Cancellation Policy";
      default: return "";
    }
  };

  const getContent = () => {
    switch (activeModal) {
      case "terms": return TERMS_AND_CONDITIONS_TEXT;
      case "privacy": return PRIVACY_POLICY_TEXT;
      case "refund": return REFUND_POLICY_TEXT;
      default: return "";
    }
  };

  const getIcon = () => {
    switch (activeModal) {
      case "terms": return FileText;
      case "privacy": return ShieldCheck;
      case "refund": return RefreshCw;
      default: return FileText;
    }
  };

  const title = getTitle();
  const content = getContent();
  const Icon = getIcon();

  return (
    <LegalModalContext.Provider value={{ activeModal, openTerms, openPrivacy, openRefund, closeModal }}>
      {children}

      {/* Global Legal Modal Overlay */}
      {activeModal && (
        <div data-overlay-root className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-3 font-sans animate-fade-in sm:p-4 md:p-6">
          {/* Backdrop overlay click to close */}
          <div
            className="absolute inset-0"
            onClick={closeModal}
            aria-hidden="true"
          />

          {/* Modal Container */}
          <div ref={legalPanelRef} role="dialog" aria-modal="true" aria-labelledby="legal-dialog-title" tabIndex={-1} className="relative z-10 flex max-h-[92vh] w-full max-w-4xl animate-dialog-in flex-col overflow-hidden rounded-lg border border-line-strong bg-surface text-fg shadow-float outline-none sm:max-h-[88vh]">

            {/* Header */}
            <div className="flex items-center justify-between gap-4 border-b border-line bg-raised px-5 py-4 sm:px-8 sm:py-5">
              <div className="flex items-center gap-3.5">
                <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-canvas text-fg-2 sm:flex">
                  <Icon size={18} aria-hidden="true" />
                </div>
                <div>
                  <h1 id="legal-dialog-title" className="text-lg font-semibold text-fg">{title}</h1>
                  <p className="text-xs text-fg-2 mt-0.5">
                    ExoQuest Platform Legal Documentation • Updated August 2026
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-3 ml-auto">
                {/* Switch Document Buttons (Desktop) */}
                <div className="hidden sm:flex items-center gap-1.5 bg-raised p-1 rounded-md border border-line">
                  <button
                    type="button"
                    onClick={openTerms}
                    className={`px-3 py-1 text-xs font-semibold rounded transition-colors ${
                      activeModal === "terms"
                        ? "bg-signal text-on-signal"
                        : "text-fg-2 hover:text-fg hover:bg-highlight"
                    }`}
                  >
                    Terms
                  </button>
                  <button
                    type="button"
                    onClick={openPrivacy}
                    className={`px-3 py-1 text-xs font-semibold rounded transition-colors ${
                      activeModal === "privacy"
                        ? "bg-signal text-on-signal"
                        : "text-fg-2 hover:text-fg hover:bg-highlight"
                    }`}
                  >
                    Privacy
                  </button>
                  <button
                    type="button"
                    onClick={openRefund}
                    className={`px-3 py-1 text-xs font-semibold rounded transition-colors ${
                      activeModal === "refund"
                        ? "bg-signal text-on-signal"
                        : "text-fg-2 hover:text-fg hover:bg-highlight"
                    }`}
                  >
                    Refund Policy
                  </button>
                </div>

                {/* Close Button */}
                <button
                  type="button"
                  onClick={closeModal}
                  className="flex h-10 w-10 items-center justify-center rounded-md border border-line bg-raised text-fg-2 transition-colors hover:bg-highlight hover:text-fg"
                  title="Close modal (Esc)"
                  aria-label="Close modal"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Content Body */}
            <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8 sm:py-8 space-y-6 text-sm text-fg-2 leading-relaxed">
              <Markdown
                remarkPlugins={[remarkGfm]}
                components={{
                  h1: ({ children }) => (
                    <div className="mb-6 pb-3 border-b border-line">
                      <h2 className="text-xl sm:text-2xl font-semibold text-fg tracking-tight">{children}</h2>
                    </div>
                  ),
                  h2: ({ children }) => (
                    <h3 className="text-base sm:text-lg font-semibold text-signal mt-8 mb-3 pt-2 flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-signal inline-block"></span>
                      <span>{children}</span>
                    </h3>
                  ),
                  h3: ({ children }) => (
                    <h4 className="text-sm font-semibold text-fg mt-5 mb-2">{children}</h4>
                  ),
                  p: ({ children }) => (
                    <p className="mb-4 text-fg-2 leading-7">{children}</p>
                  ),
                  ul: ({ children }) => (
                    <ul className="mb-4 space-y-2 pl-4 list-disc marker:text-fg-3">{children}</ul>
                  ),
                  ol: ({ children }) => (
                    <ol className="mb-4 space-y-2 pl-4 list-decimal marker:text-fg-3">{children}</ol>
                  ),
                  li: ({ children }) => (
                    <li className="text-fg-2 leading-6">{children}</li>
                  ),
                  strong: ({ children }) => (
                    <strong className="font-semibold text-fg">{children}</strong>
                  ),
                  code: ({ children }) => (
                    <code className="rounded bg-highlight px-1.5 py-0.5 font-mono text-xs text-signal">{children}</code>
                  ),
                }}
              >
                {content}
              </Markdown>
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-raised px-5 py-3.5 sm:px-8">
              <div className="flex items-center gap-2 text-xs text-fg-2">
                <span>Have questions?</span>
                <a href="mailto:support@exoquest.dev" className="inline-flex min-h-10 items-center text-signal hover:underline sm:min-h-0">
                  Contact Support
                </a>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                {/* Mobile Switch Tabs */}
                <div className="flex sm:hidden items-center gap-2 text-xs">
                  <button type="button" onClick={openTerms} className={`inline-flex min-h-10 items-center hover:underline ${activeModal === "terms" ? "text-signal font-semibold" : "text-fg-2"}`}>
                    Terms
                  </button>
                  <span className="text-fg-3">·</span>
                  <button type="button" onClick={openPrivacy} className={`inline-flex min-h-10 items-center hover:underline ${activeModal === "privacy" ? "text-signal font-semibold" : "text-fg-2"}`}>
                    Privacy
                  </button>
                  <span className="text-fg-3">·</span>
                  <button type="button" onClick={openRefund} className={`inline-flex min-h-10 items-center hover:underline ${activeModal === "refund" ? "text-signal font-semibold" : "text-fg-2"}`}>
                    Refund
                  </button>
                </div>

                <button
                  type="button"
                  onClick={closeModal}
                  className="ml-2 inline-flex h-10 items-center gap-2 rounded-md bg-signal px-4 text-sm font-medium text-on-signal transition-colors hover:bg-signal-hover md:h-8"
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  <span>Close</span>
                </button>
              </div>
            </div>

          </div>
        </div>
      )}
    </LegalModalContext.Provider>
  );
}
