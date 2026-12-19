"use client";

import React, { useState, useEffect, useRef } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkDirective from "remark-directive";
import rehypeSlug from "rehype-slug";
import rehypeRaw from "rehype-raw";
import { visit } from "unist-util-visit";
import { PrismLight as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";
import ts from "react-syntax-highlighter/dist/esm/languages/prism/typescript";
import js from "react-syntax-highlighter/dist/esm/languages/prism/javascript";
import py from "react-syntax-highlighter/dist/esm/languages/prism/python";
import html from "react-syntax-highlighter/dist/esm/languages/prism/markup";
import css from "react-syntax-highlighter/dist/esm/languages/prism/css";
import bash from "react-syntax-highlighter/dist/esm/languages/prism/bash";
import json from "react-syntax-highlighter/dist/esm/languages/prism/json";
import cpp from "react-syntax-highlighter/dist/esm/languages/prism/cpp";
import { Check, Copy, Info, AlertTriangle, Lightbulb, EyeOff, ImageOff } from "lucide-react";
import dynamic from "next/dynamic";
import { cn } from "@/shared/lib/cn";

SyntaxHighlighter.registerLanguage("typescript", ts);
SyntaxHighlighter.registerLanguage("ts", ts);
SyntaxHighlighter.registerLanguage("javascript", js);
SyntaxHighlighter.registerLanguage("js", js);
SyntaxHighlighter.registerLanguage("python", py);
SyntaxHighlighter.registerLanguage("html", html);
SyntaxHighlighter.registerLanguage("css", css);
SyntaxHighlighter.registerLanguage("bash", bash);
SyntaxHighlighter.registerLanguage("json", json);
SyntaxHighlighter.registerLanguage("cpp", cpp);

const MermaidBlock = dynamic(() => import("./MermaidBlock"), { ssr: false });

// Plugin to handle remark-directive
function remarkDirectiveRehype() {
  return (tree: any) => {
    visit(tree, (node) => {
      if (
        node.type === "textDirective" ||
        node.type === "leafDirective" ||
        node.type === "containerDirective"
      ) {
        const data = node.data || (node.data = {});
        const hast = {
          type: "element",
          tagName: node.name,
          properties: node.attributes,
        };
        data.hName = hast.tagName;
        data.hProperties = hast.properties;
      }
    });
  };
}

function CodeBlock({ className, children, ...props }: any) {
  const [copied, setCopied] = useState(false);
  const match = /language-(\w+)/.exec(className || "");
  const lang = match ? match[1] : "";
  const codeString = String(children).replace(/\n$/, "");

  const handleCopy = () => {
    navigator.clipboard.writeText(codeString);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (lang === "mermaid") {
    return <MermaidBlock chart={codeString} />;
  }

  return (
    <div className="relative group my-8 rounded-xl overflow-hidden border border-white/10 bg-[#09090b] shadow-2xl">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/5 bg-[#121216]">
        <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">{lang || "text"}</span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-white/10 text-slate-400 text-xs transition-colors"
          title="Copy code"
        >
          {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
          <span>Copy</span>
        </button>
      </div>
      <div className="text-[13.5px] leading-relaxed overflow-x-auto">
        <SyntaxHighlighter
          style={vscDarkPlus as any}
          language={lang}
          PreTag="div"
          customStyle={{ margin: 0, padding: "1.5rem", background: "transparent" }}
          {...props}
        >
          {codeString}
        </SyntaxHighlighter>
      </div>
    </div>
  );
}


function MarkdownImage({ src, alt }: { src: string; alt?: string }) {
  const [error, setError] = useState(false);
  
  if (!src) return null;
  
  if (error) {
    return (
      <div className="my-10 flex flex-col items-center justify-center py-10 px-6 rounded-xl border border-dashed border-white/10 bg-white/[0.02] text-slate-500 text-sm">
        <ImageOff size={24} className="mb-3 opacity-50" />
        <span className="font-medium">Image failed to load</span>
        {alt && <span className="mt-2 text-xs opacity-75">{alt}</span>}
      </div>
    );
  }

  return (
    <img 
      src={src} 
      alt={alt || ""} 
      loading="lazy" 
      onError={() => setError(true)}
      className="rounded-xl border border-white/10 shadow-2xl my-10 w-full max-h-[600px] object-cover object-left-top" 
    />
  );
}

// Callout components
function Callout({ type, title, children }: any) {
  const config = {
    note: { icon: Info, color: "text-blue-400", bg: "bg-blue-500/10", border: "border-blue-500/20" },
    warning: { icon: AlertTriangle, color: "text-orange-400", bg: "bg-orange-500/10", border: "border-orange-500/20" },
    tip: { icon: Lightbulb, color: "text-emerald-400", bg: "bg-emerald-500/10", border: "border-emerald-500/20" },
    spoiler: { icon: EyeOff, color: "text-purple-400", bg: "bg-purple-500/10", border: "border-purple-500/20" },
  };
  
  const current = config[type as keyof typeof config] || config.note;
  const Icon = current.icon;
  const [revealed, setRevealed] = useState(type !== "spoiler");

  if (type === "spoiler") {
    return (
      <div className={`my-6 rounded-xl border ${current.border} ${current.bg} overflow-hidden transition-all duration-300`}>
        <div 
          className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-white/5 transition-colors"
          onClick={() => setRevealed(!revealed)}
        >
          <Icon className={`${current.color}`} size={18} />
          <span className={`font-semibold ${current.color}`}>
            {title || "Spoiler (Click to reveal)"}
          </span>
        </div>
        {revealed && (
          <div className="px-4 pb-4 pt-1 text-slate-300">
            {children}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`my-6 rounded-xl border ${current.border} ${current.bg} px-4 py-4 flex gap-4`}>
      <Icon className={`shrink-0 ${current.color} mt-0.5`} size={20} />
      <div>
        {title && <h5 className={`font-semibold mb-1 ${current.color}`}>{title}</h5>}
        <div className="text-slate-300 leading-relaxed text-sm">
          {children}
        </div>
      </div>
    </div>
  );
}

interface MarkdownViewProps {
  source: string;
  className?: string;
}

export function MarkdownView({ source, className }: MarkdownViewProps) {
  if (!source) return null;

  return (
    <div
      className={cn(
        "prose prose-invert max-w-none w-full text-[15.5px] leading-8 text-slate-300",
        "prose-headings:text-white prose-headings:font-bold prose-headings:scroll-mt-32 prose-headings:tracking-tight",
        "prose-h3:text-xl prose-h3:mb-4 prose-h3:mt-8",
        "prose-p:mb-6",
        "prose-a:text-emerald-400 prose-a:no-underline hover:prose-a:underline prose-a:font-medium",
        "prose-img:rounded-xl prose-img:border prose-img:border-white/10 prose-img:shadow-2xl prose-img:w-full prose-img:max-h-[600px] prose-img:object-cover prose-img:object-left-top prose-img:my-10",
        "prose-blockquote:border-l-4 prose-blockquote:border-emerald-500 prose-blockquote:pl-5 prose-blockquote:italic prose-blockquote:text-slate-400 prose-blockquote:bg-emerald-500/5 prose-blockquote:py-2 prose-blockquote:pr-4 prose-blockquote:rounded-r-xl prose-blockquote:my-8",
        "prose-ul:marker:text-emerald-500/50 prose-ol:marker:text-emerald-500/50 prose-li:my-2",
        "prose-hr:border-white/10 prose-hr:my-12",
        "[&_table]:w-full [&_table]:border-collapse [&_table]:my-8",
        "[&_thead]:bg-[#121216]",
        "[&_th]:border [&_th]:border-white/10 [&_th]:px-4 [&_th]:py-3 [&_th]:text-left [&_th]:font-semibold [&_th]:text-slate-200",
        "[&_td]:border [&_td]:border-white/10 [&_td]:px-4 [&_td]:py-3",
        "[&_tr:nth-child(even)]:bg-white/[0.02]",
        className
      )}
    >
      <Markdown
        remarkPlugins={[remarkGfm, remarkDirective, remarkDirectiveRehype]}
        rehypePlugins={[rehypeRaw, rehypeSlug]}
        components={({
          pre: ({ children, ...props }: any) => {
            const codeEl = React.isValidElement(children) ? children as any : null;
            if (codeEl && codeEl.props?.node?.tagName === "code") {
              // Extract the language class from the original node properties if possible
              const nodeClasses = codeEl.props.node?.properties?.className;
              const className = Array.isArray(nodeClasses) ? nodeClasses.join(" ") : (codeEl.props.className || "");
              return <CodeBlock className={className} children={codeEl.props.children} />;
            }
            return <pre {...props}>{children}</pre>;
          },
          code: ({ className, children, node, ...props }: any) => {
            return (
              <code className={cn("font-mono text-emerald-300 bg-emerald-500/10 px-1.5 py-0.5 rounded text-[0.85em] break-words", className)} {...props}>
                {children}
              </code>
            );
          },
          a: ({ href, children }: any) => (
            <a href={href} target={href?.startsWith("#") ? "_self" : "_blank"} rel="noopener noreferrer" className="text-emerald-400 hover:underline">
              {children}
            </a>
          ),
          h1: ({ children, ...props }: any) => (
            <h1 className="text-2xl font-bold text-white mb-6 mt-12 tracking-tight flex items-baseline gap-2" {...props}>
              <span className="text-emerald-500 font-bold">#</span>
              <span>{children}</span>
            </h1>
          ),
          h2: ({ children, ...props }: any) => (
            <h2 className="text-[17px] font-bold text-emerald-400 mb-4 mt-8 flex items-baseline gap-2" {...props}>
              <span className="text-emerald-500 font-bold">#</span>
              <span>{children}</span>
            </h2>
          ),
          h3: ({ children, ...props }: any) => (
            <h3 className="text-base font-bold text-emerald-400 mb-4 mt-8 flex items-baseline gap-2" {...props}>
              <span className="text-emerald-500 font-bold">#</span>
              <span>{children}</span>
            </h3>
          ),
          note: (props: any) => <Callout type="note" title={props.title} children={props.children} />,
          warning: (props: any) => <Callout type="warning" title={props.title} children={props.children} />,
          tip: (props: any) => <Callout type="tip" title={props.title} children={props.children} />,
          spoiler: (props: any) => <Callout type="spoiler" title={props.title} children={props.children} />,
          img: ({ src, alt }: any) => <MarkdownImage src={src || ""} alt={alt} />,
          details: ({ children }: any) => (
            <details className="my-6 rounded-xl border border-white/10 bg-white/[0.02] [&_summary::-webkit-details-marker]:hidden">
              {children}
            </details>
          ),
          summary: ({ children }: any) => (
            <summary className="cursor-pointer px-4 py-3 font-semibold text-slate-300 hover:text-white hover:bg-white/5 transition-colors rounded-xl flex items-center gap-2">
              <span className="text-emerald-400 select-none">▶</span> {children}
            </summary>
          ),
        }) as any}
      >
        {source}
      </Markdown>
    </div>
  );
}