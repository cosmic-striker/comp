"use client";

import { useState, useRef, useEffect } from "react";
import {
  Upload,
  HardDrive,
  Cpu,
  Trash2,
  AlertTriangle,
  RotateCcw,
  CheckCircle2,
  Terminal,
  ShieldCheck,
  Loader2,
  Database,
  Clock,
  Box,
} from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import toast from "react-hot-toast";

export type DynamicConnectionType = "http" | "https" | "tcp" | "udp" | "ssh" | "direct";

export interface DockerExposedPortMeta {
  port: number;
  protocol: "tcp" | "udp";
}

export interface DockerArchiveMeta {
  uploadId: string;
  filename: string;
  sizeBytes: number;
  sizeFormatted: string;
  digest: string;
  repoTags?: string[];
  layersCount?: number;
  exposedPorts?: DockerExposedPortMeta[];
  architecture?: string;
  os?: string;
  validationStatus?: string;
}

const WEB_PORTS = new Set([80, 443, 3000, 3001, 4000, 5000, 5173, 8000, 8080, 8081, 8443, 8888, 9000]);

function suggestConnectionType(port: number, protocol: string, current?: string): DynamicConnectionType {
  if (protocol === "udp") return "udp";
  if (port === 22 || port === 2222) return "ssh";
  if (port === 443 || port === 8443) return "https";
  if (WEB_PORTS.has(port)) return current === "https" ? "https" : "http";
  return "tcp";
}

export interface DockerTarUploadFieldProps {
  hasInstance: boolean;
  onHasInstanceChange: (hasInstance: boolean) => void;
  allowDockerHub?: boolean;
  allowDockerTar?: boolean;
  dockerTarUploadId?: string;
  dockerTarMetadata?: DockerArchiveMeta | null;
  dockerImage?: string;
  dockerPort?: number;
  containerProtocol?: "tcp" | "udp";
  connectionType?: DynamicConnectionType | "direct";
  sshUser?: string;
  memoryLimit?: string;
  cpuLimit?: number;
  storageLimit?: string;
  instanceTtlMinutes?: number;
  maxRenews?: number;
  onChange: (patch: {
    dockerTarUploadId?: string;
    dockerTarMetadata?: DockerArchiveMeta | null;
    dockerImage?: string;
    dockerPort?: number;
    containerProtocol?: "tcp" | "udp";
    connectionType?: DynamicConnectionType;
    sshUser?: string;
    memoryLimit?: string;
    cpuLimit?: number;
    storageLimit?: string;
    instanceTtlMinutes?: number;
    maxRenews?: number;
  }) => void;
  accentColor?: "cyan" | "purple" | "amber";
}

export function DockerTarUploadField({
  hasInstance,
  onHasInstanceChange,
  allowDockerHub = true,
  allowDockerTar = true,
  dockerTarUploadId,
  dockerTarMetadata,
  dockerImage = "",
  dockerPort = 80,
  containerProtocol = "tcp",
  connectionType = "http",
  sshUser = "",
  memoryLimit = "256m",
  cpuLimit = 0.5,
  storageLimit = "512m",
  instanceTtlMinutes = 10,
  maxRenews = 3,
  onChange,
  accentColor = "cyan",
}: DockerTarUploadFieldProps) {
  const [tarUploading, setTarUploading] = useState(false);
  const [tarUploadProgress, setTarUploadProgress] = useState(0);
  const [tarUploadError, setTarUploadError] = useState("");
  const [isDragOver, setIsDragOver] = useState(false);
  const [sourceMode, setSourceMode] = useState<"hub" | "tar">(() => {
    if (!allowDockerTar) return "hub";
    return allowDockerHub && !dockerTarUploadId && (!dockerImage || !dockerImage.startsWith("staged/")) ? "hub" : "tar";
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!allowDockerTar) {
      setSourceMode("hub");
    } else if (!allowDockerHub) {
      setSourceMode("tar");
    } else if (dockerTarUploadId || dockerTarMetadata) {
      setSourceMode("tar");
    } else if (dockerImage && !dockerImage.startsWith("staged/")) {
      setSourceMode("hub");
    }
  }, [allowDockerHub, allowDockerTar, dockerTarUploadId, dockerTarMetadata, dockerImage]);

  const isCyan = accentColor === "cyan";
  const isAmber = accentColor === "amber";
  const textAccent = isCyan ? "text-signal" : isAmber ? "text-warn" : "text-signal";
  const activeTabClass = isCyan
    ? "border-signal/40 bg-signal/10 text-signal"
    : isAmber
    ? "border-warn/35 bg-warn/10 text-warn"
    : "border-signal/40 bg-signal/10 text-signal";

  async function handleTarUpload(file: File) {
    if (!file) return;
    setTarUploadError("");

    if (!file.name.toLowerCase().endsWith(".tar")) {
      const err = "Invalid format: Only prebuilt Docker image archive (.tar) files are supported.";
      setTarUploadError(err);
      toast.error("File must have a .tar extension");
      return;
    }

    const maxBytes = 500 * 1024 * 1024;
    if (file.size > maxBytes) {
      const err = "Archive file size exceeds the 500 MB limit.";
      setTarUploadError(err);
      toast.error("File exceeds 500 MB limit");
      return;
    }

    setTarUploading(true);
    setTarUploadProgress(0);

    const formData = new FormData();
    formData.append("dockerTar", file);

    try {
      const res = await apiClient.post("/api/challenges/upload-docker-tar", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            setTarUploadProgress(percent);
          }
        },
      });

      if (res.data?.success) {
        const exposedPorts: DockerExposedPortMeta[] = Array.isArray(res.data.exposedPorts) ? res.data.exposedPorts : [];
        const patch: Parameters<typeof onChange>[0] = {
          dockerImage: "",
          dockerTarUploadId: res.data.uploadId,
          dockerTarMetadata: {
            uploadId: res.data.uploadId,
            filename: res.data.filename || file.name,
            sizeBytes: res.data.sizeBytes || file.size,
            sizeFormatted: res.data.sizeFormatted,
            digest: res.data.digest,
            repoTags: res.data.repoTags,
            layersCount: res.data.layersCount,
            exposedPorts,
            architecture: res.data.architecture,
            os: res.data.os,
            validationStatus: res.data.validationStatus,
          },
        };
        if (exposedPorts.length > 0) {
          const first = exposedPorts[0];
          const detectedProto = first.protocol === "udp" ? "udp" : "tcp";
          patch.dockerPort = first.port;
          patch.containerProtocol = detectedProto;
          patch.connectionType = suggestConnectionType(first.port, detectedProto, connectionType);
        }
        onChange(patch);
        toast.success("Docker TAR archive validated & quarantined successfully!");
      }
    } catch (err: any) {
      console.error("Docker TAR upload failed:", err);
      const msg = err.response?.data?.message || err.message || "Failed to upload and validate Docker archive.";
      setTarUploadError(msg);
      toast.error(msg);
    } finally {
      setTarUploading(false);
    }
  }

  async function handleRemoveTar() {
    if (dockerTarUploadId) {
      try {
        await apiClient.delete(`/api/challenges/upload-docker-tar/${dockerTarUploadId}`);
      } catch (err) {
        console.error("Failed to delete quarantined upload:", err);
      }
    }
    onChange({
      dockerTarUploadId: "",
      dockerTarMetadata: null,
    });
    setTarUploadProgress(0);
    setTarUploadError("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    toast.success("Docker archive removed.");
  }

  function clampTTL(val: number): number {
    if (Number.isNaN(val)) return 10;
    return Math.min(20, Math.max(5, Math.round(val)));
  }

  function clampRenews(val: number): number {
    if (Number.isNaN(val)) return 3;
    return Math.min(5, Math.max(0, Math.round(val)));
  }

  return (
    <div className="rounded-lg border border-line bg-raised p-5 space-y-4">
      {/* Challenge Execution Type Selector: Static vs Dynamic */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <Terminal size={16} className={textAccent} />
          <span className="text-xs font-semibold text-fg">
            Challenge Execution Model
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              onHasInstanceChange(false);
              setTarUploadError("");
            }}
            className={`text-left rounded-md border p-3.5 transition-all ${
              !hasInstance
                ? isCyan
                  ? "border-signal/40 bg-signal/10 text-fg"
                  : "border-signal/40 bg-signal/10 text-fg"
                : "border-line bg-raised text-fg-2 hover:border-line-strong hover:text-fg"
            }`}
          >
            <div className="text-xs font-semibold">Static Challenge</div>
            <div className="text-xs opacity-75 mt-0.5">
              Question, downloadable files, or crypto/forensics without live container instances
            </div>
          </button>

          <button
            type="button"
            onClick={() => onHasInstanceChange(true)}
            className={`text-left rounded-md border p-3.5 transition-all ${
              hasInstance
                ? isCyan
                  ? "border-signal/40 bg-signal/10 text-fg"
                  : "border-signal/40 bg-signal/10 text-fg"
                : "border-line bg-raised text-fg-2 hover:border-line-strong hover:text-fg"
            }`}
          >
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Box size={14} className={textAccent} />
              <span>Dynamic Instance (Docker)</span>
            </div>
            <div className="text-xs opacity-75 mt-0.5">
              Isolated on-demand container spun up per participant or team with TTL
            </div>
          </button>
        </div>
      </div>

      {hasInstance && (
        <div className="space-y-4 pt-3 border-t border-line">
          {/* Source Selector: Docker Hub vs Prebuilt TAR */}
          {allowDockerHub && allowDockerTar && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-fg-2">
                Container Image Source
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-md bg-canvas border border-line">
                <button
                  type="button"
                  onClick={() => {
                    setSourceMode("hub");
                    setTarUploadError("");
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                    sourceMode === "hub"
                      ? activeTabClass
                      : "text-fg-2 hover:text-fg"
                  }`}
                >
                  Docker Hub / Registry
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSourceMode("tar");
                    setTarUploadError("");
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                    sourceMode === "tar"
                      ? activeTabClass
                      : "text-fg-2 hover:text-fg"
                  }`}
                >
                  Direct Docker TAR Upload
                </button>
              </div>
            </div>
          )}

          {/* Mode 1: Docker Hub Image Input */}
          {sourceMode === "hub" && allowDockerHub && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-fg-2">
                Docker Image Name *
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={dockerImage}
                  onChange={(e) =>
                    onChange({
                      dockerImage: e.target.value.trim(),
                      dockerTarUploadId: "",
                      dockerTarMetadata: null,
                    })
                  }
                  placeholder="e.g. vulnerable/web-sqli:latest, exoquest/pwn:1.0"
                  className="w-full rounded-md border border-line bg-canvas px-4 py-2.5 text-sm text-fg font-mono placeholder:text-fg-3 outline-none focus:border-signal"
                  required={hasInstance && sourceMode === "hub"}
                />
              </div>
              <p className="mt-1 text-xs text-fg-3">
                Must be an accessible image from Docker Hub or your pre-configured container registry.
              </p>
            </div>
          )}

          {/* Mode 2: Docker TAR Archive Upload */}
          {allowDockerTar && sourceMode === "tar" && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-fg-2">
                Docker Image Archive (.tar) *
              </label>

              {dockerTarUploadId && dockerTarMetadata ? (
                <div className="rounded-md border border-signal/40 bg-signal/10 p-4 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-lg bg-signal/10 text-signal mt-0.5">
                      <ShieldCheck size={20} />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-fg font-mono">
                          {dockerTarMetadata.filename}
                        </span>
                        <span className="px-2 py-0.5 rounded text-xs font-mono bg-signal/10 text-signal font-semibold">
                          {dockerTarMetadata.sizeFormatted}
                        </span>
                      </div>
                      <div className="text-xs text-fg-2 font-mono">
                        Digest: {dockerTarMetadata.digest.slice(0, 16)}...
                      </div>
                      {dockerTarMetadata.exposedPorts && dockerTarMetadata.exposedPorts.length > 0 && (
                        <div className="text-xs text-ok font-mono">
                          Exposed: {dockerTarMetadata.exposedPorts.map((p) => `${p.port}/${p.protocol}`).join(", ")}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemoveTar}
                    className="p-2 rounded-lg text-bad hover:bg-bad/10 transition-colors"
                    title="Remove archive"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ) : (
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".tar"
                    onChange={(e) => {
                      if (e.target.files?.[0]) handleTarUpload(e.target.files[0]);
                    }}
                    className="hidden"
                  />
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragOver(true);
                    }}
                    onDragLeave={() => setIsDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragOver(false);
                      if (e.dataTransfer.files?.[0]) handleTarUpload(e.dataTransfer.files[0]);
                    }}
                    className={`cursor-pointer rounded-md border-2 border-dashed p-6 text-center transition-all ${
                      isDragOver
                        ? "border-signal/40 bg-signal/10"
                        : "border-line bg-canvas hover:border-line-strong hover:bg-highlight"
                    }`}
                  >
                    {tarUploading ? (
                      <div className="space-y-3">
                        <Loader2 size={28} className="mx-auto animate-spin text-signal" />
                        <div className="text-xs font-semibold text-fg">Uploading & Analyzing Docker Archive...</div>
                        <div className="w-48 mx-auto h-2 bg-highlight rounded-full overflow-hidden">
                          <div
                            className="h-full bg-signal transition-all duration-200"
                            style={{ width: `${tarUploadProgress}%` }}
                          />
                        </div>
                        <div className="text-xs font-mono text-fg-2">{tarUploadProgress}%</div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <Upload size={24} className="mx-auto text-fg-2" />
                        <div className="text-xs font-semibold text-fg">
                          Click to select or drag & drop a Docker image archive (.tar)
                        </div>
                        <div className="text-xs text-fg-3">
                          Exported via <code className="text-signal">docker save -o challenge.tar image:tag</code> (Max 500 MB)
                        </div>
                      </div>
                    )}
                  </div>
                  {tarUploadError && (
                    <p className="mt-2 text-xs text-bad flex items-center gap-1.5">
                      <AlertTriangle size={14} className="shrink-0" />
                      <span>{tarUploadError}</span>
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Network Connection & Port Configuration */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-fg-2">
                Container Port *
              </label>
              <input
                type="number"
                value={dockerPort}
                onChange={(e) => {
                  const p = parseInt(e.target.value) || 80;
                  onChange({
                    dockerPort: p,
                    connectionType: suggestConnectionType(p, containerProtocol, connectionType),
                  });
                }}
                className="w-full rounded-md border border-line bg-canvas px-4 py-2.5 text-sm text-fg font-mono outline-none focus:border-signal"
                min="1"
                max="65535"
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-fg-2">
                Protocol
              </label>
              <select
                value={containerProtocol}
                onChange={(e) => {
                  const proto = e.target.value as "tcp" | "udp";
                  onChange({
                    containerProtocol: proto,
                    connectionType: proto === "udp" ? "udp" : connectionType === "udp" ? "tcp" : connectionType,
                  });
                }}
                className="w-full rounded-md border border-line bg-canvas px-3 py-2.5 text-sm text-fg outline-none focus:border-signal cursor-pointer"
              >
                <option value="tcp">TCP</option>
                <option value="udp">UDP</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-fg-2">
                Access Presentation
              </label>
              <select
                value={connectionType}
                onChange={(e) => onChange({ connectionType: e.target.value as DynamicConnectionType })}
                className="w-full rounded-md border border-line bg-canvas px-3 py-2.5 text-sm text-fg outline-none focus:border-signal cursor-pointer"
              >
                <option value="http">HTTP (Web Link)</option>
                <option value="https">HTTPS (Secure Web Link)</option>
                <option value="tcp">TCP (Netcat / nc command)</option>
                <option value="ssh">SSH (Terminal Shell)</option>
                <option value="udp">UDP Service</option>
              </select>
            </div>
          </div>

          {/* SSH User if SSH access */}
          {connectionType === "ssh" && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-fg-2">
                SSH Username (Optional)
              </label>
              <input
                type="text"
                value={sshUser}
                onChange={(e) => onChange({ sshUser: e.target.value })}
                placeholder="e.g. ctf, hacker, root"
                className="w-full rounded-md border border-line bg-canvas px-4 py-2.5 text-sm text-fg font-mono outline-none focus:border-signal"
              />
            </div>
          )}

          {/* Resource & Lifecycle Limits */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-fg-2 flex items-center gap-1">
                <Database size={12} className="text-fg-3" aria-hidden="true" />
                <span>Memory</span>
              </label>
              <select
                value={memoryLimit}
                onChange={(e) => onChange({ memoryLimit: e.target.value })}
                className="w-full rounded-md border border-line bg-canvas px-2.5 py-2 text-xs text-fg outline-none focus:border-signal"
              >
                <option value="128m">128 MB</option>
                <option value="256m">256 MB</option>
                <option value="512m">512 MB</option>
                <option value="1g">1 GB</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-fg-2 flex items-center gap-1">
                <Cpu size={12} className="text-fg-3" aria-hidden="true" />
                <span>CPU Quota</span>
              </label>
              <select
                value={cpuLimit}
                onChange={(e) => onChange({ cpuLimit: parseFloat(e.target.value) || 0.5 })}
                className="w-full rounded-md border border-line bg-canvas px-2.5 py-2 text-xs text-fg outline-none focus:border-signal"
              >
                <option value="0.25">0.25 Core</option>
                <option value="0.5">0.5 Core</option>
                <option value="1">1.0 Core</option>
                <option value="2">2.0 Cores</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-fg-2 flex items-center gap-1">
                <Clock size={12} className="text-fg-3" aria-hidden="true" />
                <span>Instance TTL</span>
              </label>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min="5"
                  max="60"
                  value={instanceTtlMinutes}
                  onChange={(e) => onChange({ instanceTtlMinutes: clampTTL(parseInt(e.target.value)) })}
                  className="w-full rounded-md border border-line bg-canvas px-2.5 py-2 text-xs text-fg font-mono outline-none focus:border-signal"
                />
                <span className="text-xs text-fg-3">min</span>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-fg-2 flex items-center gap-1">
                <RotateCcw size={12} className="text-fg-3" aria-hidden="true" />
                <span>Max Renews</span>
              </label>
              <input
                type="number"
                min="0"
                max="10"
                value={maxRenews}
                onChange={(e) => onChange({ maxRenews: clampRenews(parseInt(e.target.value)) })}
                className="w-full rounded-md border border-line bg-canvas px-2.5 py-2 text-xs text-fg font-mono outline-none focus:border-signal"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
