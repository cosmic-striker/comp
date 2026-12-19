"use client";

import React, { useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";

interface MarkdownViewProps {
  content: string;
  className?: string;
}

export function MarkdownView({ content, className = "" }: MarkdownViewProps) {
  if (!content || !content.trim()) {
    return <p className="text-xs text-fg-3 italic">No description provided.</p>;
  }

  return (
    <div className={`max-w-[72ch] text-sm leading-relaxed text-fg-2 ${className}`}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => <h1 className="text-lg font-semibold text-fg mt-4 mb-2 border-b border-line pb-1">{children}</h1>,
          h2: ({ children }) => <h2 className="text-base font-semibold text-signal mt-3 mb-1.5">{children}</h2>,
          h3: ({ children }) => <h3 className="text-sm font-semibold text-fg mt-2 mb-1">{children}</h3>,
          p: ({ children }) => <p className="mb-2 leading-relaxed text-fg-2">{children}</p>,
          ul: ({ children }) => <ul className="list-disc pl-5 mb-2 space-y-1">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-5 mb-2 space-y-1">{children}</ol>,
          li: ({ children }) => <li className="text-fg-2">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-signal/40 pl-3 my-2 italic text-fg-2 bg-signal/10 py-1 rounded-r">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto my-3 border border-line rounded-lg">
              <table className="min-w-full divide-y divide-line text-left text-xs">{children}</table>
            </div>
          ),
          th: ({ children }) => <th className="px-3 py-2 bg-raised font-semibold text-fg text-xs">{children}</th>,
          td: ({ children }) => <td className="px-3 py-2 border-t border-line font-mono text-xs text-fg-2">{children}</td>,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-signal hover:text-signal-hover underline underline-offset-2 transition-colors"
            >
              {children}
            </a>
          ),
          code: ({ className, children, ...props }: any) => {
            const isInline = !className && typeof children === "string" && !children.includes("\n");
            if (isInline) {
              return (
                <code className="px-1.5 py-0.5 rounded bg-highlight text-signal font-mono text-xs">
                  {children}
                </code>
              );
            }
            return <CodeBlock className={className}>{children}</CodeBlock>;
          },
        }}
      >
        {content}
      </Markdown>
    </div>
  );
}

function CodeBlock({ className, children }: { className?: string; children: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const codeString = String(children).replace(/\n$/, "");
  const match = /language-(\w+)/.exec(className || "");
  const lang = match ? match[1] : "";

  const handleCopy = () => {
    navigator.clipboard.writeText(codeString);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative group my-3 rounded-md overflow-hidden border border-line bg-canvas">
      <div className="flex items-center justify-between px-3.5 py-1.5 border-b border-line bg-raised">
        <span className="text-xs font-mono text-signal">{lang || "CODE"}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono hover:bg-highlight text-fg-2 hover:text-fg transition-colors"
        >
          {copied ? <Check size={12} className="text-ok" /> : <Copy size={12} />}
          <span>{copied ? "COPIED" : "COPY"}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto font-mono text-xs text-fg leading-relaxed">
        <code>{codeString}</code>
      </pre>
    </div>
  );
}
