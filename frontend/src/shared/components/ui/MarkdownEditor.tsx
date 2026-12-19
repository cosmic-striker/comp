"use client";

import dynamic from "next/dynamic";
import "@uiw/react-md-editor/markdown-editor.css";

const MDEditor = dynamic(
  () => import("@uiw/react-md-editor").then((mod) => mod.default),
  { ssr: false }
);

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  height?: number;
  preview?: "live" | "edit" | "preview";
}

export function MarkdownEditor({
  value,
  onChange,
  placeholder,
  height = 360,
  preview = "live",
}: MarkdownEditorProps) {
  return (
    <div
      data-color-mode="dark"
      className="rounded-lg border border-white/10 bg-[#0a0e14] overflow-hidden"
    >
      <MDEditor
        value={value}
        onChange={(v) => onChange(v ?? "")}
        height={height}
        preview={preview}
        textareaProps={{ placeholder }}
      />
    </div>
  );
}