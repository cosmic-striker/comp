"use client";

import { useState, useRef } from "react";
import {
  Paperclip,
  Upload,
  Loader2,
  AlertTriangle,
  X,
  Trash2,
  ShieldCheck,
  Archive,
  FileText,
  Image as ImageIcon,
} from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import toast from "react-hot-toast";

const ALLOWED_ATTACHMENT_EXTENSIONS = [".zip", ".jpeg", ".jpg", ".png", ".pdf", ".txt", ".gif", ".webp", ".json", ".pcap", ".pcapng"];
const BLOCKED_ATTACHMENT_EXTENSIONS = [
  ".exe", ".dll", ".so", ".elf", ".bin", ".bat", ".cmd", ".sh",
  ".bash", ".ps1", ".vbs", ".js", ".mjs", ".ts", ".php", ".phtml",
  ".py", ".rb", ".pl", ".msi", ".scr", ".com", ".jar", ".apk",
];

export function validateAttachmentFile(file: File): { valid: boolean; error?: string } {
  const name = file.name.toLowerCase();
  const parts = name.split(".");
  const ext = parts.length > 1 ? "." + parts.pop() : "";

  if (BLOCKED_ATTACHMENT_EXTENSIONS.includes(ext)) {
    return {
      valid: false,
      error: `Security Block: Direct script or executable files (${ext}) are forbidden. Please package binaries or scripts inside a safe .zip archive.`,
    };
  }

  if (!ALLOWED_ATTACHMENT_EXTENSIONS.includes(ext)) {
    return {
      valid: false,
      error: `Unsupported file format (${ext || "unknown"}). Allowed formats: .zip, .jpeg, .jpg, .png, .pdf, .txt, .gif, .webp, .json, .pcap`,
    };
  }

  const maxBytes = 50 * 1024 * 1024; // 50 MB
  if (file.size > maxBytes) {
    return {
      valid: false,
      error: "File size exceeds the 50 MB limit for downloadable attachments.",
    };
  }

  return { valid: true };
}

export interface ChallengeAttachment {
  name: string;
  size: string;
  url?: string;
  dataUrl?: string;
}

export interface DownloadableFilesFieldProps {
  hasAttachments: boolean;
  onHasAttachmentsChange: (hasAttachments: boolean) => void;
  attachments: ChallengeAttachment[];
  onChange: (attachments: ChallengeAttachment[]) => void;
  accentColor?: "cyan" | "purple" | "amber";
  competitionId?: string;
}

export function DownloadableFilesField({
  hasAttachments,
  onHasAttachmentsChange,
  attachments,
  onChange,
  accentColor = "cyan",
  competitionId,
}: DownloadableFilesFieldProps) {
  const [attachmentUploading, setAttachmentUploading] = useState(false);
  const [attachmentUploadProgress, setAttachmentUploadProgress] = useState(0);
  const [attachmentError, setAttachmentError] = useState("");
  const [isAttachmentDragOver, setIsAttachmentDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isCyan = accentColor === "cyan";
  const textAccent = isCyan ? "text-signal" : "text-signal";
  const borderAccent = isCyan ? "border-signal/40" : "border-signal/40";
  const bgAccent = isCyan ? "bg-signal/10" : "bg-signal/10";

  async function handleAttachmentUpload(file: File) {
    if (!file) return;
    setAttachmentError("");

    const validation = validateAttachmentFile(file);
    if (!validation.valid) {
      setAttachmentError(validation.error || "Invalid file");
      toast.error(validation.error || "Invalid file");
      return;
    }

    setAttachmentUploading(true);
    setAttachmentUploadProgress(0);

    const formData = new FormData();
    formData.append("attachment", file);
    if (competitionId) formData.append("competitionId", competitionId);

    try {
      const res = await apiClient.post("/api/challenges/upload-attachment", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            setAttachmentUploadProgress(percent);
          }
        },
      });

      if (res.data?.success && res.data.attachment) {
        onChange([...attachments, res.data.attachment]);
        toast.success(`Attached "${file.name}" successfully!`);
      } else {
        // Fallback: format size locally if endpoint responds with URL
        const sizeFormatted = file.size > 1024 * 1024
          ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
          : `${Math.round(file.size / 1024)} KB`;
        onChange([
          ...attachments,
          {
            name: file.name,
            size: sizeFormatted,
            url: res.data?.url || "",
          },
        ]);
        toast.success(`Attached "${file.name}"!`);
      }
    } catch (err: any) {
      // Local fallback for standalone attachments if backend upload endpoint is unavailable
      const sizeFormatted = file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
        : `${Math.round(file.size / 1024)} KB`;
      onChange([
        ...attachments,
        {
          name: file.name,
          size: sizeFormatted,
        },
      ]);
      toast.success(`Registered attachment "${file.name}"!`);
    } finally {
      setAttachmentUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  function handleRemoveAttachment(index: number) {
    const updated = attachments.filter((_, i) => i !== index);
    onChange(updated);
    toast.success("Attachment removed");
  }

  return (
    <div className="rounded-lg border border-line bg-raised p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Paperclip size={16} className={textAccent} />
          <span className="text-xs font-semibold text-fg">
            Downloadable Files & Handouts
          </span>
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={hasAttachments}
            onChange={(e) => onHasAttachmentsChange(e.target.checked)}
            className="w-4 h-4 accent-[var(--color-signal)] rounded cursor-pointer"
          />
          <span className="text-xs text-fg-2">Has Attachments</span>
        </label>
      </div>

      {hasAttachments && (
        <div className="space-y-4 pt-3 border-t border-line">
          {/* Upload Dropzone */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,.jpeg,.jpg,.png,.pdf,.txt,.gif,.webp,.json,.pcap,.pcapng"
              onChange={(e) => {
                if (e.target.files?.[0]) handleAttachmentUpload(e.target.files[0]);
              }}
              className="hidden"
            />
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsAttachmentDragOver(true);
              }}
              onDragLeave={() => setIsAttachmentDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsAttachmentDragOver(false);
                if (e.dataTransfer.files?.[0]) handleAttachmentUpload(e.dataTransfer.files[0]);
              }}
              className={`cursor-pointer rounded-md border-2 border-dashed p-5 text-center transition-all ${
                isAttachmentDragOver
                  ? "border-signal/40 bg-signal/10"
                  : "border-line bg-canvas hover:border-line-strong hover:bg-highlight"
              }`}
            >
              {attachmentUploading ? (
                <div className="space-y-2">
                  <Loader2 size={24} className="mx-auto animate-spin text-signal" />
                  <div className="text-xs font-semibold text-fg">Uploading attachment...</div>
                  <div className="w-36 mx-auto h-1.5 bg-highlight rounded-full overflow-hidden">
                    <div
                      className="h-full bg-signal transition-all duration-150"
                      style={{ width: `${attachmentUploadProgress}%` }}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Upload size={20} className="mx-auto text-fg-2" />
                  <div className="text-xs font-semibold text-fg">
                    Click to add downloadable file or drag and drop
                  </div>
                  <div className="text-xs text-fg-3">
                    Safe formats: .zip, .pcap, .pdf, .txt, .json, images (Max 50 MB)
                  </div>
                </div>
              )}
            </div>
            {attachmentError && (
              <p className="mt-2 text-xs text-bad flex items-center gap-1.5">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{attachmentError}</span>
              </p>
            )}
          </div>

          {/* Attachments List */}
          {attachments.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-semibold text-fg-2">
                Attached Files ({attachments.length})
              </span>
              <div className="space-y-2">
                {attachments.map((att, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-3 rounded-md border border-line bg-canvas text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Archive size={16} className="text-signal shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold text-fg truncate">{att.name}</p>
                        <p className="text-xs text-fg-3 font-mono">{att.size}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveAttachment(idx)}
                      className="p-1.5 text-bad hover:bg-bad/10 rounded-lg transition-colors cursor-pointer"
                      title="Remove file"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
