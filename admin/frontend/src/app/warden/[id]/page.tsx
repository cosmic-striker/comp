"use client";

import { useEffect, useState, useCallback, use } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle, BarChart3, Download, ExternalLink, Flag, Globe, Layers, Lock, Plus, Radio, RotateCcw, Settings, Shield, SlidersHorizontal, Trash2, Users,
} from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import { useAuthStore, getStoredAdminToken, decodeJwtPayload, storeAdminToken } from "@/shared/modules/auth/authStore";
import { ConsoleHeader } from "@/shared/components/layout/ConsoleHeader";
import { Footer } from "@/shared/components/layout/Footer";
import { PageFrame } from "@/shared/components/layout/PageFrame";
import { UpgradePlanModal } from "@/shared/components/competitions/UpgradePlanModal";
import { DockerTarUploadField, type DockerArchiveMeta, type DynamicConnectionType } from "@/shared/components/competitions/DockerTarUploadField";
import { DownloadableFilesField, type ChallengeAttachment } from "@/shared/components/competitions/DownloadableFilesField";
import { MarkdownView } from "@/shared/components/ui/MarkdownView";
import { Button, buttonClasses } from "@/shared/components/ui/Button";
import { Badge, humanize, toneFor } from "@/shared/components/ui/Badge";
import { SectionHeader, Skeleton } from "@/shared/components/ui/States";
import { Panel } from "@/shared/components/ui/Card";
import { Sheet } from "@/shared/components/ui/Sheet";
import { Field, FieldGroup, Switch } from "@/shared/components/ui/Field";
import { Input, Select, Textarea } from "@/shared/components/ui/Input";
import { SegmentedControl, Tabs } from "@/shared/components/ui/Tabs";
import { Dialog } from "@/shared/components/ui/Dialog";
import { ConsoleNav, ConsolePanel } from "@/shared/components/layout/ConsoleNav";
import { ForceChangeCredentialsModal } from "@/shared/components/auth/ForceChangeCredentialsModal";
import { OverviewTab } from "./_components/OverviewTab";
import { ChallengesTab } from "./_components/ChallengesTab";
import { WavesTab } from "./_components/WavesTab";
import { StaffTab } from "./_components/StaffTab";
import { AnnouncementsTab } from "./_components/AnnouncementsTab";
import { AntiCheatTab } from "./_components/AntiCheatTab";
import { IssuesTab } from "./_components/IssuesTab";
import { ChoiceGroup, SettingsSection } from "./_components/SettingsParts";
import toast from "react-hot-toast";

const DEFAULT_AUTHORS = [
  "wh173",
  "Spirit",
  "Startlight",
  "Diavolo",
  "D@mon",
  "Cosmic-Striker",
  "Codemmer",
  "JuJu"
];

const DEFAULT_CATEGORIES = [
  "Web Exploitation",
  "Binary Exploitation",
  "Forensics",
  "Networking",
  "Kernel",
  "OSINT",
  "Cryptography",
  "Reverse Engineering",
  "Artificial Intelligence",
  "Misc"
];

const DIFFICULTIES = ["Easy", "Medium", "Hard", "Insane"] as const;

const DIFFICULTY_DEFAULTS: Record<string, { points: number }> = {
  Easy: { points: 250 },
  Medium: { points: 500 },
  Hard: { points: 750 },
  Insane: { points: 1000 },
};

function deduplicateList(items: string[], removedList: string[] = []): string[] {
  const removedSet = new Set(removedList.map((r) => r.trim().toLowerCase()));
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of items) {
    if (!raw) continue;
    const trimmed = raw.trim();
    const key = trimmed.toLowerCase();
    if (!seen.has(key) && !removedSet.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }

  return result.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

interface ChallengeHintItem {
  id: string;
  text: string;
  cost: number;
}

interface WardenOverview {
  competition: any;
  stats: {
    totalChallenges: number;
    totalSolves: number;
    totalWaves: number;
    totalTeams: number;
    totalParticipants: number;
    antiCheatAlerts: number;
  };
}

export default function WardenConsolePage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const competitionId = resolvedParams.id;
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, isAuthInitialized } = useAuthStore();

  // Resolve role from store or synchronously from token payload
  const activeRole = (() => {
    if (user?.role) return user.role.toLowerCase();
    if (typeof window !== "undefined") {
      const token = getStoredAdminToken();
      const payload = token ? decodeJwtPayload(token) : null;
      if (payload?.role) return String(payload.role).toLowerCase();
    }
    return "";
  })();


  useEffect(() => {
    if (typeof window !== "undefined") {
      const urlParams = new URLSearchParams(window.location.search);
      const tokenParam = urlParams.get("token");
      if (tokenParam) {
        storeAdminToken(tokenParam);
        const payload = decodeJwtPayload(tokenParam);
        if (payload) {
          useAuthStore.getState().setAuth(
            {
              id: String(payload.id || payload.userId || payload.sub || ""),
              username: payload.username || "Organizer",
              email: payload.email || "",
              role: payload.role || "organizer",
              competitionId: payload.competitionId || undefined,
              mustChangePassword: Boolean(payload.mustChangePassword ?? payload.must_change_password),
            },
            tokenParam
          );
        }
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, "", cleanUrl);
      }
    }
  }, []);

  // Enforce staff authentication: unauthenticated visits are redirected to organizer login
  useEffect(() => {
    if (isAuthInitialized && !isAuthenticated) {
      const hasToken =
        typeof window !== "undefined" && Boolean(getStoredAdminToken());
      if (!hasToken) {
        router.push(
          `/auth/organizer-login?competitionId=${encodeURIComponent(competitionId)}&returnTo=${encodeURIComponent(pathname)}`
        );
      }
    }
  }, [isAuthInitialized, isAuthenticated, competitionId, pathname, router]);

  const [activeTab, setActiveTab] = useState<"overview" | "challenges" | "waves" | "staff" | "announcements" | "anticheat" | "issues" | "settings">("overview");
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<WardenOverview | null>(null);
  const comp = overview?.competition || (overview as any) || {};

  const isOrganizer = Boolean(
    activeRole === "organizer" ||
    activeRole === "admin" ||
    activeRole === "superadmin" ||
    (user?.username && user.username.toLowerCase() === "sakeen") ||
    (user?.email && (
      (comp?.organizerEmail && user.email.toLowerCase() === String(comp.organizerEmail).toLowerCase()) ||
      (comp?.wardenEmail && user.email.toLowerCase() === String(comp.wardenEmail).toLowerCase())
    )) ||
    (user?.id && (
      (comp?.wardenId && user.id === comp.wardenId) ||
      (comp?.userId && user.id === comp.userId)
    ))
  );
  const canManageCompetition = isOrganizer || activeRole === "warden";
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [upgradeModal, setUpgradeModal] = useState<{
    open: boolean;
    targetPlan?: "pro" | "enterprise";
    featureName?: string;
  }>({ open: false });

  // Issues & Moderator Reports State
  const [issues, setIssues] = useState<any[]>([]);
  const [issuesLoading, setIssuesLoading] = useState(false);
  const [issueCategoryFilter, setIssueCategoryFilter] = useState<string>("all");
  const [issueStatusFilter, setIssueStatusFilter] = useState<string>("all");
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [submittingIssue, setSubmittingIssue] = useState(false);
  const [issueForm, setIssueForm] = useState({
    title: "",
    category: "challenge_glitch",
    severity: "medium",
    description: "",
  });
  const [resolvingIssueId, setResolvingIssueId] = useState<string | null>(null);
  const [resolutionText, setResolutionText] = useState("");

  // Tab Specific Data
  const [challenges, setChallenges] = useState<any[]>([]);
  const [waves, setWaves] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [cheatLogs, setCheatLogs] = useState<any[]>([]);

  // Staff State
  const [staffList, setStaffList] = useState<any[]>([]);
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [staffForm, setStaffForm] = useState({
    email: "",
    username: "",
    password: "",
    role: "warden",
  });
  const [isReleasingWave, setIsReleasingWave] = useState<string | null>(null);

  // Challenge Author & Category Custom Management (Scoped strictly to this competition)
  const compAuthorsKey = `exoquest_comp_${competitionId}_custom_authors`;
  const compRemovedAuthorsKey = `exoquest_comp_${competitionId}_removed_authors`;
  const compCategoriesKey = `exoquest_comp_${competitionId}_custom_categories`;
  const compRemovedCategoriesKey = `exoquest_comp_${competitionId}_removed_categories`;

  const [removedCategories, setRemovedCategories] = useState<string[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(compRemovedCategoriesKey);
        return saved ? JSON.parse(saved) : [];
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  const [removedAuthors, setRemovedAuthors] = useState<string[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(compRemovedAuthorsKey);
        return saved ? JSON.parse(saved) : [];
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  const [customCategories, setCustomCategories] = useState<string[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(compCategoriesKey);
        return saved ? JSON.parse(saved) : [];
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  const [customAuthors, setCustomAuthors] = useState<string[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(compAuthorsKey);
        return saved ? JSON.parse(saved) : [];
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  const [newCustomCategoryInput, setNewCustomCategoryInput] = useState("");
  const [newCustomAuthorInput, setNewCustomAuthorInput] = useState("");
  const [showManageOptionsModal, setShowManageOptionsModal] = useState(false);
  const [manageTab, setManageTab] = useState<"categories" | "authors">("authors");

  const allCategories = deduplicateList(
    [...DEFAULT_CATEGORIES, ...customCategories, ...challenges.map((c) => c.category).filter(Boolean)],
    removedCategories
  );

  const defaultCompAuthors = [
    comp?.organizerName,
    user?.username,
    "Tournament Staff",
    "Warden",
    "Author",
  ].filter(Boolean) as string[];

  const allAuthors = deduplicateList(
    [...defaultCompAuthors, ...customAuthors, ...challenges.map((c) => c.author).filter(Boolean) as string[]],
    removedAuthors
  );

  function addCustomCategory(cat: string) {
    if (!cat.trim()) return;
    const trimmed = cat.trim();
    setCustomCategories((prev) => {
      if (prev.some((c) => c.toLowerCase() === trimmed.toLowerCase())) return prev;
      const next = [...prev, trimmed];
      if (typeof window !== "undefined") {
        localStorage.setItem(compCategoriesKey, JSON.stringify(next));
      }
      return next;
    });
    setRemovedCategories((prev) => prev.filter((r) => r.toLowerCase() !== trimmed.toLowerCase()));
    setNewCustomCategoryInput("");
    toast.success(`Added custom category "${trimmed}"`);
  }

  function addCustomAuthor(authorName: string) {
    if (!authorName.trim()) return;
    const trimmed = authorName.trim();
    setCustomAuthors((prev) => {
      if (prev.some((a) => a.toLowerCase() === trimmed.toLowerCase())) return prev;
      const next = [...prev, trimmed];
      if (typeof window !== "undefined") {
        localStorage.setItem(compAuthorsKey, JSON.stringify(next));
      }
      return next;
    });
    setRemovedAuthors((prev) => prev.filter((r) => r.toLowerCase() !== trimmed.toLowerCase()));
    setNewCustomAuthorInput("");
    toast.success(`Added custom author "${trimmed}"`);
  }

  function removeCategory(catToRemove: string) {
    const key = catToRemove.trim().toLowerCase();
    setRemovedCategories((prev) => {
      if (prev.includes(key)) return prev;
      const next = [...prev, key];
      if (typeof window !== "undefined") {
        localStorage.setItem(compRemovedCategoriesKey, JSON.stringify(next));
      }
      return next;
    });
    toast.success(`Removed "${catToRemove}" from dropdown options`);
  }

  function removeAuthor(authorToRemove: string) {
    const key = authorToRemove.trim().toLowerCase();
    setRemovedAuthors((prev) => {
      if (prev.includes(key)) return prev;
      const next = [...prev, key];
      if (typeof window !== "undefined") {
        localStorage.setItem(compRemovedAuthorsKey, JSON.stringify(next));
      }
      return next;
    });
    toast.success(`Removed "${authorToRemove}" from dropdown options`);
  }

  // Challenge Modal State (Zero XP, zero tags for competitions)
  const [showChalModal, setShowChalModal] = useState(false);
  const [editingChal, setEditingChal] = useState<any | null>(null);
  const [descTab, setDescTab] = useState<"write" | "preview">("write");
  const [chalForm, setChalForm] = useState({
    title: "",
    author: "Tournament Staff",
    category: "Web Exploitation",
    difficulty: "Easy" as "Easy" | "Medium" | "Hard" | "Insane",
    points: 250,
    flag: "",
    description: "",
    hasAttachments: false,
    attachments: [] as ChallengeAttachment[],
    hints: [] as ChallengeHintItem[],
    active: true,
    hasInstance: false,
    isPremium: false,
    maxRenews: 3,
    dockerImage: "",
    dockerTarUploadId: "",
    dockerTarMetadata: null as DockerArchiveMeta | null,
    dockerPort: 80,
    containerProtocol: "tcp" as "tcp" | "udp",
    connectionType: "http" as DynamicConnectionType,
    sshUser: "",
    memoryLimit: "256m",
    cpuLimit: 0.5,
    storageLimit: "512m",
    instanceTtlMinutes: 10,
    dynamicDecay: true,
    minPoints: 100,
    wave: 1,
  });

  const addHint = () => {
    setChalForm((prev) => ({
      ...prev,
      hints: [...prev.hints, { id: Math.random().toString(36).substring(2, 9), text: "", cost: 0 }],
    }));
  };

  const updateHintText = (index: number, text: string) => {
    setChalForm((prev) => {
      const nextHints = [...prev.hints];
      nextHints[index] = { ...nextHints[index], text };
      return { ...prev, hints: nextHints };
    });
  };

  const updateHintCost = (index: number, cost: number) => {
    setChalForm((prev) => {
      const nextHints = [...prev.hints];
      nextHints[index] = { ...nextHints[index], cost };
      return { ...prev, hints: nextHints };
    });
  };

  const removeHint = (index: number) => {
    setChalForm((prev) => ({
      ...prev,
      hints: prev.hints.filter((_, i) => i !== index),
    }));
  };

  // Wave Modal State
  const [showWaveModal, setShowWaveModal] = useState(false);
  const [waveName, setWaveName] = useState("");
  const [wavePublishAt, setWavePublishAt] = useState("");
  const [waveChallengeIds, setWaveChallengeIds] = useState<string[]>([]);

  // Announcement State
  const [annTitle, setAnnTitle] = useState("");
  const [annMessage, setAnnMessage] = useState("");
  const [annType, setAnnType] = useState<"toast" | "alert" | "background">("toast");

  // Settings Form State & Tabs
  const [settingsForm, setSettingsForm] = useState<any>({});
  const [rulesTab, setRulesTab] = useState<"write" | "preview">("write");
  const [savingSettings, setSavingSettings] = useState(false);

  // Sleek in-app modal confirmation state (zero native alerts or confirms)
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    isDestructive?: boolean;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: "",
    message: "",
    confirmLabel: "Confirm",
    isDestructive: false,
    onConfirm: () => {},
  });

  const requestConfirm = (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel = "Confirm",
    isDestructive = false
  ) => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      confirmLabel,
      isDestructive,
      onConfirm: () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        onConfirm();
      },
    });
  };

  const showToast = (msg: string) => {
    toast.success(msg);
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3500);
  };

  const showErrorToast = (msg: string) => {
    toast.error(msg);
  };

  const loadOverview = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiClient.get(`/api/warden/competitions/${competitionId}`);
      setOverview(res.data);
      setSettingsForm(res.data.competition || {});
      // Check if organizer needs to change credentials
      try {
        const meRes = await apiClient.get("/api/competitions/organizer/me");
        if (meRes.data?.organizer?.mustChangePassword) {
          setMustChangePassword(true);
        }
      } catch {}
    } catch (err: any) {
      if (err.response?.status === 403) {
        setError("Access Denied: You are not an authorized Warden for this competition.");
      } else if (err.response?.status === 401) {
        router.push("/auth/organizer-login");
      } else {
        // Fallback: fetch from competition backend microservice (port 5002)
        try {
          const backendUrl = process.env.NEXT_PUBLIC_COMPETITIONS_API_URL || "http://localhost:5002";
          const compRes = await fetch(`${backendUrl}/api/competitions/${competitionId}`);
          if (compRes.ok) {
            const compData = await compRes.json();
            setOverview({
              competition: compData,
              stats: {
                totalChallenges: compData.challenges?.length || 0,
                totalSolves: 0,
                totalWaves: 1,
                totalTeams: compData.registeredTeams?.length || 0,
                totalParticipants: compData.registeredUsers?.length || 0,
                antiCheatAlerts: 0,
              }
            });
            setSettingsForm(compData);
            return;
          }
        } catch {}
        setError("Failed to load Warden console.");
      }
    } finally {
      setLoading(false);
    }
  }, [competitionId, router]);

  const loadChallenges = useCallback(async () => {
    try {
      const res = await apiClient.get(`/api/warden/competitions/${competitionId}/challenges`);
      setChallenges(res.data || []);
    } catch {}
  }, [competitionId]);

  const loadWaves = useCallback(async () => {
    try {
      const res = await apiClient.get(`/api/warden/competitions/${competitionId}/waves`);
      setWaves(res.data || []);
    } catch {}
  }, [competitionId]);

  const loadAnnouncements = useCallback(async () => {
    try {
      const res = await apiClient.get(`/api/warden/competitions/${competitionId}/announcements`);
      setAnnouncements(res.data || []);
    } catch {}
  }, [competitionId]);

  const loadCheatLogs = useCallback(async () => {
    try {
      const res = await apiClient.get(`/api/warden/competitions/${competitionId}/anti-cheat`);
      setCheatLogs(res.data || []);
    } catch {}
  }, [competitionId]);

  const loadStaff = useCallback(async () => {
    try {
      const res = await apiClient.get(`/api/warden/competitions/${competitionId}/staff`);
      setStaffList(Array.isArray(res.data) ? res.data : res.data?.staff || []);
    } catch {}
  }, [competitionId]);

  const loadIssues = useCallback(async () => {
    try {
      setIssuesLoading(true);
      const res = await apiClient.get(`/api/warden/competitions/${competitionId}/issues`);
      setIssues(res.data?.issues || res.data || []);
    } catch (err) {
      console.error("Failed to load tournament issues", err);
    } finally {
      setIssuesLoading(false);
    }
  }, [competitionId]);

  const handleCreateIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueForm.title.trim() || !issueForm.description.trim()) {
      showErrorToast("Title and description are required.");
      return;
    }
    setSubmittingIssue(true);
    try {
      const res = await apiClient.post(`/api/competitions/${competitionId}/issues`, issueForm);
      if (res.status === 200 || res.status === 201) {
        showToast("Issue report filed successfully!");
        setShowIssueModal(false);
        setIssueForm({ title: "", category: "challenge_glitch", severity: "medium", description: "" });
        loadIssues();
      } else {
        showErrorToast(res.data?.message || "Failed to submit issue");
      }
    } catch (err: any) {
      showErrorToast(err.response?.data?.message || "Error submitting issue");
    } finally {
      setSubmittingIssue(false);
    }
  };

  const handleUpdateIssueStatus = async (issueId: string, status: string, resolution?: string) => {
    try {
      const res = await apiClient.patch(`/api/warden/competitions/${competitionId}/issues/${issueId}`, {
        status,
        resolution,
      });
      if (res.status === 200) {
        showToast(`Issue status changed to ${status.toUpperCase()}`);
        setResolvingIssueId(null);
        setResolutionText("");
        loadIssues();
      }
    } catch (err: any) {
      showErrorToast(err.response?.data?.message || "Failed to update issue status");
    }
  };

  useEffect(() => {
    const rawFav = overview?.competition?.faviconUrl;
    if (!rawFav || typeof document === "undefined") return;
    const resolvedFav = rawFav.startsWith("/api/")
      ? `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:5006"}${rawFav}`
      : rawFav;
    let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = resolvedFav;
  }, [overview?.competition?.faviconUrl]);

  useEffect(() => {
    loadOverview();
    loadChallenges();
    loadWaves();
    loadStaff();
    loadIssues();
  }, [loadOverview, loadChallenges, loadWaves, loadStaff, loadIssues]);

  useEffect(() => {
    if (activeTab === "challenges") loadChallenges();
    if (activeTab === "waves") loadWaves();
    if (activeTab === "staff") loadStaff();
    if (activeTab === "announcements") loadAnnouncements();
    if (activeTab === "anticheat") loadCheatLogs();
    if (activeTab === "issues") loadIssues();
  }, [activeTab, loadChallenges, loadWaves, loadStaff, loadAnnouncements, loadCheatLogs, loadIssues]);

  const openCreateChallengeModal = () => {
    setEditingChal(null);
    setDescTab("write");
    const defaultDiff = "Easy";
    const defaults = DIFFICULTY_DEFAULTS[defaultDiff] || { points: 250 };
    setChalForm({
      title: "",
      author: allAuthors[0] || "Tournament Staff",
      category: allCategories[0] || DEFAULT_CATEGORIES[0],
      difficulty: defaultDiff,
      points: defaults.points,
      flag: "",
      description: "",
      hasAttachments: false,
      attachments: [],
      hints: [],
      active: true,
      hasInstance: false,
      isPremium: false,
      maxRenews: 3,
      dockerImage: "",
      dockerTarUploadId: "",
      dockerTarMetadata: null,
      dockerPort: 80,
      containerProtocol: "tcp",
      connectionType: "http",
      sshUser: "",
      memoryLimit: "256m",
      cpuLimit: 0.5,
      storageLimit: "512m",
      instanceTtlMinutes: 10,
      dynamicDecay: true,
      minPoints: 100,
      wave: 1,
    });
    setShowChalModal(true);
  };

  const openEditChallengeModal = (c: any) => {
    setEditingChal(c);
    setDescTab("write");
    const hintsList: ChallengeHintItem[] = Array.isArray(c.detailedHints) && c.detailedHints.length > 0
      ? c.detailedHints
      : Array.isArray(c.hints)
      ? c.hints.map((h: any, idx: number) => ({
          id: h.id || String(idx),
          text: typeof h === "string" ? h : h.text || h.hint || "",
          cost: typeof h === "object" ? Number(h.cost) || 0 : 0,
        }))
      : [];

    const diff = (c.difficulty || "Easy") as "Easy" | "Medium" | "Hard" | "Insane";
    setChalForm({
      title: c.title || "",
      author: c.author || allAuthors[0] || "Tournament Staff",
      category: c.category || allCategories[0] || DEFAULT_CATEGORIES[0],
      difficulty: diff,
      points: Number(c.points) || 250,
      flag: c.flag || "",
      description: c.description || "",
      hasAttachments: Boolean(c.attachments && c.attachments.length > 0),
      attachments: Array.isArray(c.attachments) ? c.attachments : [],
      hints: hintsList,
      active: c.active !== false,
      hasInstance: Boolean(c.hasInstance),
      isPremium: Boolean(c.isPremium),
      maxRenews: Number(c.maxRenews) || 3,
      dockerImage: c.dockerImage || "",
      dockerTarUploadId: c.dockerTarUploadId || "",
      dockerTarMetadata: c.dockerTarMetadata || null,
      dockerPort: Number(c.dockerPort) || 80,
      containerProtocol: (c.containerProtocol as any) || "tcp",
      connectionType: (c.connectionType as any) || "http",
      sshUser: c.sshUser || "",
      memoryLimit: c.memoryLimit || "256m",
      cpuLimit: Number(c.cpuLimit) || 0.5,
      storageLimit: c.storageLimit || "512m",
      instanceTtlMinutes: Number(c.instanceTtlMinutes) || 10,
      dynamicDecay: c.dynamicDecay !== false,
      minPoints: Number(c.minPoints) || 50,
      wave: Number(c.wave) || 1,
    });
    setShowChalModal(true);
  };

  // Handle Challenge Create / Edit
  const handleSaveChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chalForm.title.trim()) {
      showErrorToast("Challenge title is required.");
      return;
    }
    if (!chalForm.flag.trim()) {
      showErrorToast("Secret flag is required.");
      return;
    }
    try {
      const payload = {
        ...chalForm,
        points: Number(chalForm.points) || 250,
        minPoints: Number(chalForm.minPoints) || 50,
        hints: chalForm.hints.map((h) => h.text).filter(Boolean),
        detailedHints: chalForm.hints,
        attachments: chalForm.attachments,
        dockerPort: Number(chalForm.dockerPort) || 80,
        cpuLimit: Number(chalForm.cpuLimit) || 0.5,
        instanceTtlMinutes: Number(chalForm.instanceTtlMinutes) || 10,
        maxRenews: Number(chalForm.maxRenews) || 3,
      };

      const isEdit = Boolean(editingChal);
      const prevChallenges = challenges;
      const tempId = isEdit ? editingChal!.id : `temp-${Date.now()}`;
      const optimisticChal = {
        ...(editingChal || {}),
        ...payload,
        id: tempId,
        competitionId,
        createdAt: editingChal?.createdAt || new Date().toISOString(),
      };

      // Optimistically update frontend immediately
      if (isEdit) {
        setChallenges((prev) => prev.map((c) => (c.id === tempId ? optimisticChal : c)));
      } else {
        setChallenges((prev) => [...prev, optimisticChal]);
        setOverview((prev: any) =>
          prev ? { ...prev, stats: { ...prev.stats, totalChallenges: (prev.stats?.totalChallenges || 0) + 1 } } : prev
        );
      }
      setShowChalModal(false);
      setEditingChal(null);

      try {
        if (isEdit) {
          await apiClient.patch(`/api/warden/competitions/${competitionId}/challenges/${tempId}`, payload);
          showToast("Challenge updated!");
        } else {
          const res = await apiClient.post(`/api/warden/competitions/${competitionId}/challenges`, payload);
          if (res.data?.id) {
            setChallenges((prev) => prev.map((c) => (c.id === tempId ? res.data : c)));
          }
          showToast("Challenge created!");
        }
      } catch (err: any) {
        setChallenges(prevChallenges);
        if (!isEdit) {
          setOverview((prev: any) =>
            prev ? { ...prev, stats: { ...prev.stats, totalChallenges: Math.max(0, (prev.stats?.totalChallenges || 1) - 1) } } : prev
          );
        }
        throw err;
      }
    } catch (err: any) {
      showErrorToast(err.response?.data?.message || "Failed to save challenge");
    }
  };

  const handleDeleteChallenge = (chalId: string) => {
    requestConfirm(
      "Delete Target Challenge?",
      "Are you sure you want to delete this challenge? This will remove all associated solves and container records.",
      async () => {
        const prevChallenges = challenges;
        setChallenges((prev) => prev.filter((c) => c.id !== chalId));
        setOverview((prev: any) =>
          prev ? { ...prev, stats: { ...prev.stats, totalChallenges: Math.max(0, (prev.stats?.totalChallenges || 1) - 1) } } : prev
        );
        try {
          await apiClient.delete(`/api/warden/competitions/${competitionId}/challenges/${chalId}`);
          showToast("Challenge deleted");
        } catch (err: any) {
          setChallenges(prevChallenges);
          setOverview((prev: any) =>
            prev ? { ...prev, stats: { ...prev.stats, totalChallenges: (prev.stats?.totalChallenges || 0) + 1 } } : prev
          );
          showErrorToast("Failed to delete challenge");
        }
      },
      "Delete Challenge",
      true
    );
  };

  // Handle Wave Create
  const handleSaveWave = async (e: React.FormEvent) => {
    e.preventDefault();
    const prevWaves = waves;
    const tempId = `temp-wave-${Date.now()}`;
    const isoPublish = new Date(wavePublishAt).toISOString();
    const isNowPublished = new Date(isoPublish) <= new Date();
    const optimisticWave = {
      id: tempId,
      name: waveName,
      title: waveName,
      publishAt: isoPublish,
      published: isNowPublished,
      challengeIds: waveChallengeIds,
      waveNumber: waves.length + 1,
    };
    const payload = {
      name: waveName,
      publishAt: isoPublish,
      challengeIds: waveChallengeIds,
    };

    // Optimistically update frontend immediately
    setWaves((prev) => [...prev, optimisticWave]);
    setOverview((prev: any) =>
      prev ? { ...prev, stats: { ...prev.stats, totalWaves: (prev.stats?.totalWaves || 0) + 1 } } : prev
    );
    setShowWaveModal(false);
    setWaveName("");
    setWavePublishAt("");
    setWaveChallengeIds([]);

    try {
      const res = await apiClient.post(`/api/warden/competitions/${competitionId}/waves`, payload);
      if (res.data?.id) {
        setWaves((prev) => prev.map((w) => (w.id === tempId ? res.data : w)));
      }
      showToast("Wave scheduled!");
    } catch (err: any) {
      setWaves(prevWaves);
      setOverview((prev: any) =>
        prev ? { ...prev, stats: { ...prev.stats, totalWaves: Math.max(0, (prev.stats?.totalWaves || 1) - 1) } } : prev
      );
      showErrorToast("Failed to schedule wave");
    }
  };

  const handleDeleteWave = (waveId: string) => {
    requestConfirm(
      "Delete Release Wave?",
      "Are you sure you want to delete this wave? Challenges assigned to it will become unassigned.",
      async () => {
        const prevWaves = waves;
        setWaves((prev) => prev.filter((w) => w.id !== waveId));
        setOverview((prev: any) =>
          prev ? { ...prev, stats: { ...prev.stats, totalWaves: Math.max(0, (prev.stats?.totalWaves || 1) - 1) } } : prev
        );
        try {
          await apiClient.delete(`/api/warden/competitions/${competitionId}/waves/${waveId}`);
          showToast("Wave deleted");
        } catch {
          setWaves(prevWaves);
          showErrorToast("Failed to delete wave");
        }
      },
      "Delete Wave",
      true
    );
  };

  const handleReleaseWave = (waveId: string, waveName: string) => {
    requestConfirm(
      "Release Wave Now?",
      `Are you sure you want to immediately release "${waveName}" to all participants?`,
      async () => {
        const prevWaves = waves;
        setWaves((prev) => prev.map((w) => (w.id === waveId ? { ...w, published: true } : w)));
        try {
          setIsReleasingWave(waveId);
          const res = await apiClient.post(`/api/warden/competitions/${competitionId}/waves/${waveId}/release`);
          showToast(res.data?.message || "Wave released! Challenges are now live.");
        } catch (err: any) {
          setWaves(prevWaves);
          showErrorToast(err.response?.data?.message || "Failed to release wave");
        } finally {
          setIsReleasingWave(null);
        }
      },
      "Release Now",
      false
    );
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOrganizer) {
      showErrorToast("Access denied: Only competition organizers may assign staff");
      setShowStaffModal(false);
      return;
    }
    if (!staffForm.email.trim()) return;
    try {
      await apiClient.post(`/api/warden/competitions/${competitionId}/staff`, staffForm);
      showToast("Staff member assigned successfully!");
      setShowStaffModal(false);
      setStaffForm({ email: "", username: "", password: "", role: "warden" });
      loadStaff();
    } catch (err: any) {
      showErrorToast(err.response?.data?.message || err.message || "Failed to assign staff member");
    }
  };

  const handleRemoveStaff = (staffId: string, email: string) => {
    if (!isOrganizer) {
      showErrorToast("Access denied: Only competition organizers may revoke staff");
      return;
    }
    requestConfirm(
      "Revoke Staff Access?",
      `Are you sure you want to revoke staff access for ${email}?`,
      async () => {
        try {
          await apiClient.delete(`/api/warden/competitions/${competitionId}/staff/${staffId}`);
          showToast("Staff access revoked");
          loadStaff();
        } catch (err: any) {
          showErrorToast(err.response?.data?.message || "Failed to remove staff member");
        }
      },
      "Revoke Access",
      true
    );
  };

  // Handle Announcement
  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMessage.trim()) return;
    try {
      await apiClient.post(`/api/warden/competitions/${competitionId}/announcements`, {
        title: annTitle,
        message: annMessage,
        type: annType,
        isUrgent: annType === "alert",
      });
      showToast("Announcement broadcasted live to all players!");
      setAnnTitle("");
      setAnnMessage("");
      setAnnType("toast");
      loadAnnouncements();
    } catch (err: any) {
      showErrorToast("Failed to broadcast announcement");
    }
  };

  // Handle Settings Save
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiClient.patch(`/api/warden/competitions/${competitionId}`, settingsForm);
      showToast("Competition settings successfully updated!");
      loadOverview();
    } catch (err: any) {
      showErrorToast(err.response?.data?.message || "Failed to update settings");
    } finally {
      setSavingSettings(false);
    }
  };

  // Handle Export
  const handleExport = async () => {
    if (!canManageCompetition) return;
    if (comp?.plan === "basic") {
      setUpgradeModal({
        open: true,
        targetPlan: "pro",
        featureName: "1-Click   Data Export",
      });
      return;
    }
    try {
      const res = await apiClient.get(`/api/warden/competitions/${competitionId}/export`, {
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `competition-${comp?.slug || competitionId}-export.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast("Competition data exported!");
    } catch (err: any) {
      showErrorToast(err.response?.data?.message || "Failed to export competition data");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-dvh flex-col bg-canvas">
        <ConsoleHeader competitionId={competitionId} />
        <div aria-busy="true" aria-label="Loading competition console" className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="mt-3 h-7 w-80 max-w-full" />
          <Skeleton className="mt-3 h-4 w-64 max-w-full" />
          <div className="mt-8 lg:grid lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-8">
            <div className="hidden space-y-2 lg:block">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
            <div className="space-y-6">
              <Skeleton className="h-[74px] w-full" />
              <div className="grid gap-6 xl:grid-cols-2">
                <Skeleton className="h-56 w-full" />
                <Skeleton className="h-56 w-full" />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="flex min-h-dvh flex-col bg-canvas">
        <ConsoleHeader competitionId={competitionId} />
        <main className="flex flex-1 items-start justify-center px-4 pt-16 sm:items-center sm:pt-0">
          <div className="w-full max-w-[440px] rounded-lg border border-line bg-surface">
            <div className="px-6 py-6">
              <Lock size={20} aria-hidden="true" className="text-fg-3" />
              <h1 className="mt-4 text-lg font-semibold text-fg">You can’t open this console</h1>
              <p className="mt-2 text-sm leading-relaxed text-fg-2" role="alert">
                {error || "You do not have Warden permissions for this competition."}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-fg-2">Sign in with the staff account for this competition, or go back to your list.</p>
            </div>
            <div className="flex flex-col gap-2 border-t border-line px-6 py-4 sm:flex-row">
              <Link href="/auth/organizer-login" className={buttonClasses("primary")}>
                Sign in
              </Link>
              <Link href="/" className={buttonClasses("ghost")}>
                Back to competitions
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const stats = overview?.stats || {
    totalChallenges: 0,
    totalSolves: 0,
    totalWaves: 0,
    totalTeams: 0,
    totalParticipants: 0,
    antiCheatAlerts: 0,
  };

  const consoleSections = [
    { id: "overview", label: "Overview", icon: <BarChart3 size={15} aria-hidden="true" /> },
    { id: "challenges", label: "Challenges", count: stats.totalChallenges, icon: <Flag size={15} aria-hidden="true" /> },
    { id: "waves", label: "Waves", count: stats.totalWaves, icon: <Layers size={15} aria-hidden="true" /> },
    { id: "staff", label: "Staff", count: staffList.length + 1, icon: <Users size={15} aria-hidden="true" /> },
    { id: "announcements", label: "Announcements", icon: <Radio size={15} aria-hidden="true" /> },
    { id: "anticheat", label: "Anti-cheat", count: stats.antiCheatAlerts, icon: <Shield size={15} aria-hidden="true" /> },
    { id: "issues", label: "Issues", count: issues.length, icon: <AlertTriangle size={15} aria-hidden="true" /> },
    ...(canManageCompetition ? [{ id: "settings", label: "Settings", icon: <Settings size={15} aria-hidden="true" /> }] : []),
  ] as Array<{ id: typeof activeTab; label: string; count?: number; icon: React.ReactNode }>;

  return (
    <PageFrame>
      <ConsoleHeader
        competitionTitle={comp?.title || overview?.competition?.title}
        competitionSlug={comp?.slug || overview?.competition?.slug}
        competitionId={competitionId}
        isOrganizer={isOrganizer}
        currentUser={{
          username: user?.username || (user?.email ? user.email.split("@")[0] : activeRole ? activeRole.toUpperCase() : "Staff"),
          email: user?.email,
          role: isOrganizer ? "ORGANIZER" : (activeRole ? activeRole.toUpperCase() : "WARDEN"),
        }}
      />

      <main className="flex-1">
        <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8">
          {/* ─── Competition identity ─── */}
          <div className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={toneFor(comp.status)} dot={comp.status === "active"}>
                  {humanize(comp.status)}
                </Badge>
                <Badge>{humanize(comp.plan || "community")} plan</Badge>
                <span className="text-xs text-fg-3">{isOrganizer ? "Organizer access" : "Warden access"}</span>
              </div>
              <h1 className="mt-2.5 text-2xl font-semibold tracking-[-0.01em] text-fg text-balance">{comp.title}</h1>
              <dl className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-fg-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <dt className="sr-only">Address</dt>
                  <Globe size={14} aria-hidden="true" className="shrink-0 text-fg-3" />
                  <dd className="truncate font-mono text-label">{comp.customDomain ? `https://${comp.customDomain}` : `/competitions/${comp.id}`}</dd>
                </div>
                <div className="flex items-center gap-1.5">
                  <dt className="text-fg-3">Format</dt>
                  <dd>{comp.teamBased ? `Teams of up to ${comp.maxTeamSize}` : "Individual"}</dd>
                </div>
                <div className="flex items-center gap-1.5">
                  <dt className="text-fg-3">Scoring</dt>
                  <dd>{comp.dynamicScoring ? "Dynamic" : "Static"}</dd>
                </div>
              </dl>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <a
                href={`${process.env.NEXT_PUBLIC_COMPETITION_ARENA_URL || "http://localhost:3002"}/competitions/${comp.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClasses("secondary")}
              >
                <ExternalLink size={14} aria-hidden="true" />
                Public arena
                <span className="sr-only">(opens in a new tab)</span>
              </a>
              {canManageCompetition && (
                <Button
                  variant="secondary"
                  onClick={handleExport}
                  leftIcon={comp.plan === "basic" ? <Lock size={14} aria-hidden="true" /> : <Download size={14} aria-hidden="true" />}
                  title={comp.plan === "basic" ? "Data export is not included in the Basic plan" : undefined}
                >
                  Export data
                </Button>
              )}
            </div>
          </div>

          <div className="mt-6 lg:grid lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-8">
            <ConsoleNav items={consoleSections} value={activeTab} onChange={(id) => setActiveTab(id as any)} panelPrefix="console" />

            <div className="mt-6 min-w-0 lg:mt-0">
              <ConsolePanel id={activeTab} panelPrefix="console">

        {/* 1. OVERVIEW */}
        {activeTab === "overview" && (
          <OverviewTab
            comp={comp}
            stats={stats}
            onCreateChallenge={openCreateChallengeModal}
            onScheduleWave={() => setShowWaveModal(true)}
            onOpenAnnouncements={() => setActiveTab("announcements")}
            onOpenSettings={() => setActiveTab("settings")}
            canManage={canManageCompetition}
          />
        )}

        {/* 2. CHALLENGES */}
        {activeTab === "challenges" && (
          <ChallengesTab
            challenges={challenges}
            onAdd={openCreateChallengeModal}
            onEdit={(c) => openEditChallengeModal(c)}
            onDelete={(id) => handleDeleteChallenge(id)}
            canManage={canManageCompetition}
          />
        )}

        {/* 3. WAVES */}
        {activeTab === "waves" && (() => {
          const maxWaves = comp.plan === "basic" ? 2 : comp.plan === "pro" ? 10 : Infinity;
          const limitReached = waves.length >= maxWaves;

          return (
            <WavesTab
              waves={waves}
              plan={comp.plan}
              maxWaves={maxWaves}
              limitReached={limitReached}
              isReleasingWave={isReleasingWave}
              onSchedule={() => setShowWaveModal(true)}
              onUpgrade={() => setUpgradeModal({ open: true, targetPlan: comp.plan === "basic" ? "pro" : "enterprise", featureName: "Extended Wave Releases" })}
              onRelease={(id, name) => handleReleaseWave(id, name)}
              onDelete={(id) => handleDeleteWave(id)}
              canManage={canManageCompetition}
            />
          );
        })()}

        {/* 3.5. STAFF & WARDENS */}
        {activeTab === "staff" && (
          <StaffTab
            ownerEmail={comp.wardenEmail || comp.organizerEmail || "Primary Owner"}
            staffList={staffList}
            isOrganizer={isOrganizer}
            onAssign={() => setShowStaffModal(true)}
            onRemove={(id, email) => handleRemoveStaff(id, email)}
          />
        )}

        {/* 4. ANNOUNCEMENTS */}
        {activeTab === "announcements" && (
          <AnnouncementsTab
            annTitle={annTitle}
            setAnnTitle={setAnnTitle}
            annMessage={annMessage}
            setAnnMessage={setAnnMessage}
            annType={annType}
            setAnnType={setAnnType}
            onSubmit={handlePostAnnouncement}
            announcements={announcements}
            canManage={canManageCompetition}
          />
        )}

        {/* 5. ANTI-CHEAT */}
        {activeTab === "anticheat" && (
          <AntiCheatTab
            locked={comp.plan === "basic"}
            cheatLogs={cheatLogs}
            onUpgrade={() => setUpgradeModal({ open: true, targetPlan: "pro", featureName: "Anti-Cheat Telemetry & Solve Anomaly Detection" })}
          />
        )}

        {/* 6. ISSUES & MODERATOR REPORTS */}
        {activeTab === "issues" && (
          <>
            {(() => {
              const filtered = issues.filter((iss) => {
                if (issueStatusFilter !== "all" && iss.status !== issueStatusFilter) return false;
                if (issueCategoryFilter !== "all" && iss.category !== issueCategoryFilter) return false;
                return true;
              });
              return (
                <IssuesTab
                  filteredIssues={filtered}
                  issueStatusFilter={issueStatusFilter}
                  setIssueStatusFilter={setIssueStatusFilter}
                  issueCategoryFilter={issueCategoryFilter}
                  setIssueCategoryFilter={setIssueCategoryFilter}
                  issuesLoading={issuesLoading}
                  onRefresh={loadIssues}
                  onReport={() => setShowIssueModal(true)}
                  resolvingIssueId={resolvingIssueId}
                  onStartResolve={(id) => {
                    setResolvingIssueId(id);
                    setResolutionText("");
                  }}
                  onCancelResolve={() => setResolvingIssueId(null)}
                  resolutionText={resolutionText}
                  setResolutionText={setResolutionText}
                  onUpdateStatus={(id, status, resolution) =>
                    resolution === undefined ? handleUpdateIssueStatus(id, status) : handleUpdateIssueStatus(id, status, resolution)
                  }
                />
              );
            })()}

            {/* Report issue dialog */}
            <Dialog
              isOpen={showIssueModal}
              onClose={() => setShowIssueModal(false)}
              title="Report an issue"
              description="Visible to the organizer and every warden on this competition."
              footer={
                <>
                  <Button variant="ghost" onClick={() => setShowIssueModal(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" form="issue-form" disabled={submittingIssue} isLoading={submittingIssue}>
                    {submittingIssue ? "Sending…" : "Report issue"}
                  </Button>
                </>
              }
            >
              <form id="issue-form" onSubmit={handleCreateIssue} className="space-y-4">
                <Field label="Title" required>
                  <Input
                    type="text"
                    required
                    value={issueForm.title}
                    onChange={(e) => setIssueForm({ ...issueForm, title: e.target.value })}
                    placeholder="e.g. Broken Docker container on Challenge #3"
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Category">
                    <Select value={issueForm.category} onChange={(e) => setIssueForm({ ...issueForm, category: e.target.value })}>
                      <option value="challenge_glitch">Challenge bug</option>
                      <option value="suspected_cheating">Suspected cheating</option>
                      <option value="platform_error">Platform or server error</option>
                      <option value="dispute">Scoreboard or flag dispute</option>
                      <option value="other">Other</option>
                    </Select>
                  </Field>
                  <Field label="Severity">
                    <Select value={issueForm.severity} onChange={(e) => setIssueForm({ ...issueForm, severity: e.target.value })}>
                      <option value="low">Low: typo or hint wording</option>
                      <option value="medium">Medium: one player affected</option>
                      <option value="high">High: challenge broken</option>
                      <option value="critical">Critical: infrastructure or security</option>
                    </Select>
                  </Field>
                </div>
                <Field label="Description" required hint="What happened, how to reproduce it, and which challenge or players are affected.">
                  <Textarea
                    rows={4}
                    required
                    value={issueForm.description}
                    onChange={(e) => setIssueForm({ ...issueForm, description: e.target.value })}
                    placeholder="Describe the problem, reproduction steps, affected challenge, or users involved..."
                  />
                </Field>
              </form>
            </Dialog>
          </>
        )}

        {/* 7. SETTINGS */}
        {activeTab === "settings" && canManageCompetition && (
          <div className="space-y-4">
            <SectionHeader
              title="Settings"
              description="Identity, schedule, scoring, participation limits and rules. Changes apply when you save."
              actions={
                <Button onClick={handleSaveSettings} disabled={savingSettings} isLoading={savingSettings}>
                  {savingSettings ? "Saving…" : "Save settings"}
                </Button>
              }
            />

            <Panel className="px-4 py-6 sm:px-6">
              <SettingsSection title="Identity" description="How the competition is named and found.">
                <Field label="Title">
                  <Input
                    type="text"
                    value={settingsForm.title || ""}
                    onChange={(e) => setSettingsForm({ ...settingsForm, title: e.target.value })}
                    placeholder="e.g. Diwali CTF 2026"
                  />
                </Field>
                <Field label="Tagline" hint="Shown on the competition banner and cards.">
                  <Input
                    type="text"
                    value={settingsForm.description || ""}
                    onChange={(e) => setSettingsForm({ ...settingsForm, description: e.target.value })}
                    placeholder="Short description shown on tournament banner and cards"
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Flag format"
                    hint={
                      <>
                        Preview:{" "}
                        <code className="font-mono text-fg-2">
                          {(settingsForm.flagFormat || "EXOQ").replace(/\{.*$/, "")}{"{example_flag}"}
                        </code>
                      </>
                    }
                  >
                    <Input
                      type="text"
                      value={settingsForm.flagFormat ?? "EXOQ"}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          flagFormat: e.target.value.replace(/[\s{}]/g, ""),
                        })
                      }
                      placeholder="EXOQ"
                      className="font-mono"
                    />
                  </Field>
                  <Field label="Competition favicon" hint="PNG, ICO, SVG, or WebP (max 2 MB).">
                    <div className="flex items-center gap-2.5">
                      {settingsForm.faviconUrl ? (
                        <img
                          src={
                            settingsForm.faviconUrl.startsWith("/api/")
                              ? `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:5006"}${settingsForm.faviconUrl}`
                              : settingsForm.faviconUrl
                          }
                          alt="Competition favicon"
                          className="h-9 w-9 shrink-0 rounded border border-line bg-canvas object-contain p-1"
                        />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-dashed border-line bg-canvas text-[10px] font-mono text-fg-3">
                          ICO
                        </div>
                      )}
                      <Input
                        type="text"
                        value={settingsForm.faviconUrl || ""}
                        onChange={(e) => setSettingsForm({ ...settingsForm, faviconUrl: e.target.value })}
                        placeholder="https://... or upload"
                        className="min-w-0 flex-1 font-mono text-xs"
                      />
                      <label className="inline-flex h-9 shrink-0 cursor-pointer items-center rounded-md border border-line-strong bg-canvas px-3 text-xs font-medium text-fg hover:bg-surface">
                        Upload
                        <input
                          type="file"
                          accept=".png,.ico,.webp,.jpg,.jpeg,image/png,image/x-icon,image/webp,image/jpeg"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              const fd = new FormData();
                              fd.append("favicon", file);
                              fd.append("competitionId", competitionId);
                              const res = await apiClient.post("/api/warden/uploads/favicon", fd, {
                                headers: { "Content-Type": "multipart/form-data" },
                              });
                              if (res.data?.url) {
                                setSettingsForm((prev: any) => ({ ...prev, faviconUrl: res.data.url }));
                                showToast("Favicon uploaded! Click Save settings to apply.");
                              }
                            } catch (err: any) {
                              showErrorToast(err.response?.data?.message || "Failed to upload favicon");
                            } finally {
                              e.target.value = "";
                            }
                          }}
                        />
                      </label>
                      {settingsForm.faviconUrl && (
                        <button
                          type="button"
                          onClick={() => setSettingsForm((prev: any) => ({ ...prev, faviconUrl: "" }))}
                          className="inline-flex h-9 shrink-0 items-center rounded-md border border-line-strong bg-canvas px-2.5 text-xs font-medium text-danger hover:bg-surface"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </Field>
                </div>

                <Field label="Competition banner / cover image" hint="Shown as the competition cover/header image (PNG, JPG, WebP, SVG up to 5 MB).">
                  <div className="space-y-2.5">
                    {settingsForm.banner ? (
                      <div className="relative overflow-hidden rounded-md border border-line bg-canvas">
                        <img
                          src={
                            settingsForm.banner.startsWith("/api/")
                              ? `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:5006"}${settingsForm.banner}`
                              : settingsForm.banner
                          }
                          alt="Competition banner"
                          className="h-32 w-full object-cover"
                        />
                      </div>
                    ) : null}
                    <div className="flex items-center gap-2.5">
                      <Input
                        type="text"
                        value={settingsForm.banner || ""}
                        onChange={(e) => setSettingsForm({ ...settingsForm, banner: e.target.value })}
                        placeholder="https://... or upload cover image"
                        className="min-w-0 flex-1 font-mono text-xs"
                      />
                      <label className="inline-flex h-9 shrink-0 cursor-pointer items-center rounded-md border border-line-strong bg-canvas px-3 text-xs font-medium text-fg hover:bg-surface">
                        {settingsForm.banner ? "Update" : "Upload"}
                        <input
                          type="file"
                          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              const fd = new FormData();
                              fd.append("file", file);
                              fd.append("competitionId", competitionId);
                              const res = await apiClient.post("/api/warden/uploads/favicon", fd, {
                                headers: { "Content-Type": "multipart/form-data" },
                              });
                              if (res.data?.url) {
                                setSettingsForm((prev: any) => ({ ...prev, banner: res.data.url }));
                                showToast("Banner uploaded! Click Save settings to apply.");
                              }
                            } catch (err: any) {
                              showErrorToast(err.response?.data?.message || "Failed to upload banner");
                            } finally {
                              e.target.value = "";
                            }
                          }}
                        />
                      </label>
                      {settingsForm.banner && (
                        <button
                          type="button"
                          onClick={() => setSettingsForm((prev: any) => ({ ...prev, banner: "" }))}
                          className="inline-flex h-9 shrink-0 items-center rounded-md border border-line-strong bg-canvas px-2.5 text-xs font-medium text-danger hover:bg-surface"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </Field>

                {comp.plan === "basic" ? (
                  <div className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-line bg-canvas px-3.5 py-3">
                    <div className="flex min-w-0 gap-2.5">
                      <Lock size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-fg-3" />
                      <div className="min-w-0">
                        <p className="text-label font-medium text-fg">Custom subdomain is not included in Basic</p>
                        <p className="mt-0.5 break-words font-mono text-xs text-fg-3">/competitions/{comp.id}</p>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setUpgradeModal({ open: true, targetPlan: "pro", featureName: "Custom Subdomain (.exoquest.dev)" })}
                    >
                      Compare plans
                    </Button>
                  </div>
                ) : (
                  <Field label="Subdomain" controlId="settings-slug" hint={<span className="font-mono">https://{settingsForm.slug || comp.slug || "tournament"}.exoquest.dev</span>}>
                    <div className="flex rounded-md border border-line-strong bg-canvas focus-within:border-signal focus-within:ring-2 focus-within:ring-signal/25">
                      <input
                        id="settings-slug"
                        aria-describedby="settings-slug-hint"
                        type="text"
                        value={settingsForm.slug || ""}
                        onChange={(e) => setSettingsForm({ ...settingsForm, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })}
                        placeholder="diwali26"
                        className="h-10 min-w-0 flex-1 bg-transparent px-3 font-mono text-sm text-fg placeholder:text-fg-3 focus:outline-none md:h-9"
                        autoCapitalize="none"
                        spellCheck={false}
                      />
                      <span className="flex items-center border-l border-line px-3 font-mono text-xs text-fg-3">.exoquest.dev</span>
                    </div>
                  </Field>
                )}

                <ChoiceGroup
                  label="Visibility in the arena"
                  value={settingsForm.visibility !== "restricted" ? "public" : "restricted"}
                  onChange={(v) => setSettingsForm({ ...settingsForm, visibility: v })}
                  options={[
                    { value: "public", label: "Public", description: "Listed in the arena" },
                    { value: "restricted", label: "Restricted", description: "Private; not listed" },
                  ]}
                />
              </SettingsSection>

              <SettingsSection title="Schedule and state" description="When the competition runs and whether players can play right now.">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Starts">
                    <Input
                      type="datetime-local"
                      value={settingsForm.startTime ? new Date(settingsForm.startTime).toISOString().slice(0, 16) : ""}
                      onChange={(e) => setSettingsForm({ ...settingsForm, startTime: new Date(e.target.value).toISOString() })}
                      className="font-mono"
                    />
                  </Field>
                  <Field label="Ends">
                    <Input
                      type="datetime-local"
                      value={settingsForm.endTime ? new Date(settingsForm.endTime).toISOString().slice(0, 16) : ""}
                      onChange={(e) => setSettingsForm({ ...settingsForm, endTime: new Date(e.target.value).toISOString() })}
                      className="font-mono"
                    />
                  </Field>
                </div>

                <ChoiceGroup
                  label="State"
                  columns={4}
                  value={(settingsForm.status || comp.status || "active") as "draft" | "active" | "paused" | "ended"}
                  onChange={(st) => setSettingsForm({ ...settingsForm, status: st })}
                  options={(["draft", "active", "paused", "ended"] as const).map((st) => ({ value: st, label: humanize(st) }))}
                />

                <Switch
                  checked={!!settingsForm.scoreboardFrozen}
                  onCheckedChange={(checked) => setSettingsForm({ ...settingsForm, scoreboardFrozen: checked })}
                  label={
                    <span className="inline-flex items-center gap-2">
                      Freeze scoreboard {settingsForm.scoreboardFrozen && <Badge tone="warn">Frozen</Badge>}
                    </span>
                  }
                  description="Players stop seeing score changes, usually for the final stretch. Staff still see live scores."
                />
              </SettingsSection>

              <SettingsSection title="Scoring" description="How many points a challenge is worth and who can see the scoreboard.">
                <ChoiceGroup
                  label="Scoring model"
                  value={settingsForm.dynamicScoring !== false ? "dynamic" : "static"}
                  onChange={(v) => setSettingsForm({ ...settingsForm, dynamicScoring: v === "dynamic" })}
                  options={[
                    { value: "dynamic", label: "Dynamic", description: "Points drop as more players solve" },
                    { value: "static", label: "Static", description: "Each challenge keeps its points" },
                  ]}
                />

                {settingsForm.dynamicScoring !== false && (
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Starting points" hint="100 to 5000">
                      <Input
                        type="number"
                        min={100}
                        max={5000}
                        value={settingsForm.initialChallengePoints || 500}
                        onChange={(e) => setSettingsForm({ ...settingsForm, initialChallengePoints: parseInt(e.target.value) || 500 })}
                        className="font-mono tabular-nums"
                      />
                    </Field>
                    <Field label="Minimum points" hint="50 to 1000">
                      <Input
                        type="number"
                        min={50}
                        max={1000}
                        value={settingsForm.minChallengePoints || 100}
                        onChange={(e) => setSettingsForm({ ...settingsForm, minChallengePoints: parseInt(e.target.value) || 100 })}
                        className="font-mono tabular-nums"
                      />
                    </Field>
                    <Field label="Solves to minimum" hint="5 to 100">
                      <Input
                        type="number"
                        min={5}
                        max={100}
                        value={settingsForm.decayLimit || 20}
                        onChange={(e) => setSettingsForm({ ...settingsForm, decayLimit: parseInt(e.target.value) || 20 })}
                        className="font-mono tabular-nums"
                      />
                    </Field>
                  </div>
                )}

                <ChoiceGroup
                  label="Scoreboard visibility"
                  columns={3}
                  value={(settingsForm.scoreboardVisibility || "public") as "public" | "competitors" | "hidden"}
                  onChange={(vis) => setSettingsForm({ ...settingsForm, scoreboardVisibility: vis })}
                  options={(["public", "competitors", "hidden"] as const).map((vis) => ({
                    value: vis,
                    label: vis === "public" ? "Public" : vis === "competitors" ? "Players only" : "Hidden",
                  }))}
                />
              </SettingsSection>

              <SettingsSection title="Participation and instances" description="Team rules and limits for Docker challenge instances.">
                <ChoiceGroup
                  label="Format"
                  value={settingsForm.teamBased ? "team" : "solo"}
                  onChange={(v) => setSettingsForm({ ...settingsForm, teamBased: v === "team" })}
                  options={[
                    { value: "solo", label: "Individual" },
                    { value: "team", label: "Teams" },
                  ]}
                />

                {settingsForm.teamBased && (
                  <div>
                    <label htmlFor="settings-team-size" className="flex items-baseline justify-between text-label font-medium text-fg">
                      Maximum team size
                      <span className="font-mono text-sm tabular-nums text-fg-2">{settingsForm.maxTeamSize || 4}</span>
                    </label>
                    <input
                      id="settings-team-size"
                      type="range"
                      min={1}
                      max={4}
                      value={settingsForm.maxTeamSize || 4}
                      onChange={(e) => setSettingsForm({ ...settingsForm, maxTeamSize: parseInt(e.target.value) || 4 })}
                      className="mt-2 w-full accent-[var(--color-signal)]"
                    />
                    <div className="mt-1 flex justify-between font-mono text-xs text-fg-3" aria-hidden="true">
                      <span>1</span>
                      <span>2</span>
                      <span>3</span>
                      <span>4</span>
                    </div>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Instance lifetime" hint="Minutes, 5 to 60">
                    <Input
                      type="number"
                      min={5}
                      max={60}
                      value={settingsForm.defaultInstanceTTL || 10}
                      onChange={(e) => setSettingsForm({ ...settingsForm, defaultInstanceTTL: parseInt(e.target.value) || 10 })}
                      className="font-mono tabular-nums"
                    />
                  </Field>
                  <Field label="Renewals allowed" hint="1 to 10">
                    <Input
                      type="number"
                      min={1}
                      max={10}
                      value={settingsForm.maxInstanceRenews || 3}
                      onChange={(e) => setSettingsForm({ ...settingsForm, maxInstanceRenews: parseInt(e.target.value) || 3 })}
                      className="font-mono tabular-nums"
                    />
                  </Field>
                  <Field label="Instances at once" hint="Per player or team, 1 to 3">
                    <Input
                      type="number"
                      min={1}
                      max={3}
                      value={settingsForm.maxConcurrentInstances || 1}
                      onChange={(e) => setSettingsForm({ ...settingsForm, maxConcurrentInstances: parseInt(e.target.value) || 1 })}
                      className="font-mono tabular-nums"
                    />
                  </Field>
                </div>
              </SettingsSection>

              <SettingsSection title="Rules" description="Shown to players before they join. Markdown is supported.">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span id="settings-rules-label" className="text-label font-medium text-fg">
                      Competition rules
                    </span>
                    <SegmentedControl
                      ariaLabel="Rules mode"
                      value={rulesTab}
                      onChange={(v) => setRulesTab(v)}
                      options={[
                        { value: "write", label: "Write" },
                        { value: "preview", label: "Preview" },
                      ]}
                    />
                  </div>
                  {rulesTab === "write" ? (
                    <>
                      <Textarea
                        aria-labelledby="settings-rules-label"
                        rows={10}
                        value={settingsForm.rules || ""}
                        onChange={(e) => setSettingsForm({ ...settingsForm, rules: e.target.value })}
                        placeholder={`1. No attacking the competition infrastructure or server backends.\n2. Do not share flags or solutions with other teams.\n3. Brute forcing flags is prohibited.\n4. Denial of Service (DoS/DDoS) against challenges is strictly banned.`}
                        className="font-mono text-label"
                      />
                      <div className="flex justify-end">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            const standardRules = `1. No attacking competition infrastructure, organizers, or servers.\n2. Do not share flags, hints, or solution scripts with other teams.\n3. Brute forcing flags is strictly prohibited and monitored by anti-cheat.\n4. Denial of Service (DoS/DDoS) against challenge targets will lead to disqualification.\n5. Report any glitches or platform bugs directly in the Issues tab.`;
                            setSettingsForm({ ...settingsForm, rules: standardRules });
                            toast.success("Standard CTF rules template loaded");
                          }}
                        >
                          Use standard rules
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="min-h-[240px] rounded-md border border-line bg-canvas px-4 py-3">
                      <MarkdownView content={settingsForm.rules || "*No tournament rules defined yet. Switch to the Write tab to add instructions for participants.*"} />
                    </div>
                  )}
                </div>
              </SettingsSection>
            </Panel>

            {/* Sticky save bar */}
            <div className="sticky bottom-0 z-10 -mx-4 flex items-center justify-between gap-3 border-t border-line bg-canvas/95 px-4 py-3 backdrop-blur-sm sm:mx-0 sm:rounded-lg sm:border sm:px-4">
              <span className="min-w-0 truncate text-xs text-fg-3">
                Competition ID <span className="font-mono text-fg-2">{comp.id}</span>
              </span>
              <Button onClick={handleSaveSettings} disabled={savingSettings} isLoading={savingSettings}>
                {savingSettings ? "Saving…" : "Save settings"}
              </Button>
            </div>
          </div>
        )}
              </ConsolePanel>
            </div>
          </div>
        </div>
      </main>

      {/* ─── Confirm Dialog (destructive and important actions) ─── */}
      <Dialog
        isOpen={confirmModal.isOpen}
        onClose={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
        title={confirmModal.title}
        size="sm"
        role="alertdialog"
        hideCloseButton
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))} data-autofocus>
              Cancel
            </Button>
            <Button variant={confirmModal.isDestructive ? "danger" : "primary"} onClick={confirmModal.onConfirm}>
              {confirmModal.confirmLabel || "Confirm"}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-fg-2">{confirmModal.message}</p>
      </Dialog>

      {/* ─── Challenge Add/Edit Sheet ─── */}
      <Sheet
        isOpen={showChalModal}
        onClose={() => setShowChalModal(false)}
        title={editingChal ? "Edit challenge" : "Create challenge"}
        meta={editingChal ? <Badge className="font-mono">{editingChal.id?.slice(0, 8)}</Badge> : undefined}
        description="Details, flag, hints, files and an optional Docker instance."
        onSubmit={handleSaveChallenge}
        footer={
          <>
            <Button variant="ghost" onClick={() => setShowChalModal(false)}>
              Cancel
            </Button>
            <Button type="submit">{editingChal ? "Save changes" : "Create challenge"}</Button>
          </>
        }
      >
        <div className="space-y-8">
          <FieldGroup title="Basics">
            <Field label="Title" required>
              <Input
                type="text"
                required
                value={chalForm.title}
                onChange={(e) => setChalForm({ ...chalForm, title: e.target.value })}
                placeholder="e.g. Infiltrate the Vault"
              />
            </Field>

            <div className="space-y-2">
              <Field
                label="Author"
                labelAside={
                  <button
                    type="button"
                    onClick={() => {
                      setManageTab("authors");
                      setShowManageOptionsModal(true);
                    }}
                    className="-my-2.5 inline-flex items-center gap-1 rounded py-2.5 text-xs text-signal hover:underline"
                  >
                    <SlidersHorizontal size={12} aria-hidden="true" /> Manage authors
                  </button>
                }
              >
                <Select
                  value={allAuthors.includes(chalForm.author || "") ? (chalForm.author || allAuthors[0]) : "Custom"}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== "Custom") {
                      setChalForm((prev) => ({ ...prev, author: val }));
                    } else {
                      if (allAuthors.includes(chalForm.author || "")) {
                        setChalForm((prev) => ({ ...prev, author: "" }));
                      }
                    }
                  }}
                >
                  {allAuthors.map((authorName) => (
                    <option key={authorName} value={authorName}>
                      {authorName}
                    </option>
                  ))}
                  <option value="Custom">Other author…</option>
                </Select>
              </Field>
              {(!allAuthors.includes(chalForm.author || "") || chalForm.author === "") && (
                <Input
                  aria-label="Author name"
                  value={chalForm.author || ""}
                  onChange={(e) => setChalForm((prev) => ({ ...prev, author: e.target.value }))}
                  placeholder="Type custom author name..."
                  required
                />
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Field
                  label="Category"
                  labelAside={
                    <button
                      type="button"
                      onClick={() => {
                        setManageTab("categories");
                        setShowManageOptionsModal(true);
                      }}
                      className="-my-2.5 inline-flex items-center gap-1 rounded py-2.5 text-xs text-signal hover:underline"
                    >
                      <SlidersHorizontal size={12} aria-hidden="true" /> Manage
                    </button>
                  }
                >
                  <Select
                    value={allCategories.includes(chalForm.category) ? chalForm.category : "Custom"}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val !== "Custom") {
                        setChalForm((prev) => ({ ...prev, category: val }));
                      } else {
                        if (allCategories.includes(chalForm.category)) {
                          setChalForm((prev) => ({ ...prev, category: "" }));
                        }
                      }
                    }}
                  >
                    {allCategories.map((catName) => (
                      <option key={catName} value={catName}>
                        {catName}
                      </option>
                    ))}
                    <option value="Custom">Other category…</option>
                  </Select>
                </Field>
                {(!allCategories.includes(chalForm.category) || chalForm.category === "") && (
                  <Input
                    aria-label="Category name"
                    value={chalForm.category}
                    onChange={(e) => setChalForm((prev) => ({ ...prev, category: e.target.value }))}
                    placeholder="Type custom category name..."
                    required
                  />
                )}
              </div>

              <Field label="Difficulty" hint="Changing it resets points to the difficulty default.">
                <Select
                  value={chalForm.difficulty}
                  onChange={(e) => {
                    const newDiff = e.target.value as "Easy" | "Medium" | "Hard" | "Insane";
                    const defs = DIFFICULTY_DEFAULTS[newDiff] || { points: 250 };
                    setChalForm((prev) => ({
                      ...prev,
                      difficulty: newDiff,
                      points: defs.points,
                    }));
                  }}
                >
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </FieldGroup>

          <FieldGroup title="Brief">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-label font-medium text-fg" id="chal-desc-label">
                  Description
                </span>
                <SegmentedControl
                  ariaLabel="Description mode"
                  value={descTab}
                  onChange={(v) => setDescTab(v)}
                  options={[
                    { value: "write", label: "Write" },
                    { value: "preview", label: "Preview" },
                  ]}
                />
              </div>
              {descTab === "write" ? (
                <Textarea
                  aria-labelledby="chal-desc-label"
                  rows={8}
                  value={chalForm.description}
                  onChange={(e) => setChalForm({ ...chalForm, description: e.target.value })}
                  placeholder="Challenge brief with full markdown formatting (headers, code blocks, lists, links)..."
                  className="font-mono text-label"
                />
              ) : (
                <div className="min-h-[188px] rounded-md border border-line bg-canvas px-4 py-3">
                  <MarkdownView content={chalForm.description || "*No description provided yet.*"} />
                </div>
              )}
              <p className="text-xs text-fg-3">Markdown is supported: headings, code blocks, lists and links.</p>
            </div>
          </FieldGroup>

          <FieldGroup title="Scoring and flag">
            <div className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]">
              <Field label="Points" required>
                <Input
                  type="number"
                  required
                  value={chalForm.points}
                  onChange={(e) => setChalForm({ ...chalForm, points: Number(e.target.value) || 0 })}
                  className="font-mono tabular-nums"
                />
              </Field>
              <Field
                label={chalForm.hasInstance ? "Dynamic flag prefix" : "Flag"}
                required
                hint={
                  chalForm.hasInstance ? (
                    <>
                      Each instance gets a flag like{" "}
                      <code className="font-mono text-fg-2">
                        {(comp?.flagFormat || settingsForm?.flagFormat || "EXOQ").replace(/\{.*$/, "")}{"{"}
                        {chalForm.flag || "prefix"}_&lt;hash&gt;{"}"}
                      </code>
                    </>
                  ) : undefined
                }
              >
                <Input
                  type="text"
                  required
                  value={chalForm.flag}
                  onChange={(e) => setChalForm({ ...chalForm, flag: e.target.value })}
                  placeholder={
                    chalForm.hasInstance
                      ? "my_prefix_123"
                      : `${(comp?.flagFormat || settingsForm?.flagFormat || "EXOQ").replace(/\{.*$/, "")}{...}`
                  }
                  className="font-mono"
                  spellCheck={false}
                  autoComplete="off"
                />
              </Field>
            </div>
            <Switch
              id="challenge-active-toggle"
              checked={chalForm.active}
              onCheckedChange={(checked) => setChalForm({ ...chalForm, active: checked })}
              label="Active"
              description="Players can see and solve it as soon as you save."
            />
          </FieldGroup>

          <FieldGroup title="Runtime" description="Run a Docker image per player or team.">
            <DockerTarUploadField
              hasInstance={chalForm.hasInstance}
              onHasInstanceChange={(checked) => setChalForm((prev) => ({ ...prev, hasInstance: checked }))}
              allowDockerHub={true}
              allowDockerTar={false}
              dockerTarUploadId={chalForm.dockerTarUploadId}
              dockerTarMetadata={chalForm.dockerTarMetadata}
              dockerImage={chalForm.dockerImage}
              dockerPort={chalForm.dockerPort}
              containerProtocol={chalForm.containerProtocol}
              connectionType={chalForm.connectionType}
              sshUser={chalForm.sshUser}
              memoryLimit={chalForm.memoryLimit}
              cpuLimit={chalForm.cpuLimit}
              storageLimit={chalForm.storageLimit}
              instanceTtlMinutes={chalForm.instanceTtlMinutes}
              maxRenews={chalForm.maxRenews}
              onChange={(patch) => setChalForm((prev) => ({ ...prev, ...patch }))}
              accentColor="cyan"
            />
          </FieldGroup>

          <FieldGroup title="Files" description="Handouts players can download.">
            <DownloadableFilesField
              hasAttachments={chalForm.hasAttachments}
              onHasAttachmentsChange={(checked) => setChalForm((prev) => ({ ...prev, hasAttachments: checked }))}
              attachments={chalForm.attachments}
              onChange={(attachments) => setChalForm((prev) => ({ ...prev, attachments, hasAttachments: attachments.length > 0 }))}
              accentColor="cyan"
              competitionId={competitionId}
            />
          </FieldGroup>

          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-fg">Hints</h3>
                <p className="mt-1 text-sm text-fg-2">Optional clues players unlock for a point cost.</p>
              </div>
              <Button variant="secondary" size="sm" onClick={addHint} leftIcon={<Plus size={14} aria-hidden="true" />}>
                Add hint
              </Button>
            </div>

            {chalForm.hints.map((hint, index) => (
              <div key={hint.id || index} className="rounded-md border border-line bg-canvas p-3.5">
                <div className="flex items-start gap-3">
                  <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[minmax(0,1fr)_140px]">
                    <Field label={`Hint ${index + 1}`}>
                      <Textarea
                        value={hint.text}
                        onChange={(e) => updateHintText(index, e.target.value)}
                        placeholder="Provide a clue to help solve the challenge..."
                        rows={2}
                        required
                        className="min-h-0"
                      />
                    </Field>
                    <Field label="Cost (points)">
                      <Input
                        type="number"
                        min="0"
                        value={hint.cost}
                        onChange={(e) => updateHintCost(index, parseInt(e.target.value) || 0)}
                        className="font-mono tabular-nums"
                      />
                    </Field>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeHint(index)}
                    aria-label={`Remove hint ${index + 1}`}
                    title="Remove hint"
                    className="mt-6 inline-flex h-10 w-10 md:h-8 md:w-8 shrink-0 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-bad/10 hover:text-bad"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}

            {chalForm.hints.length === 0 && <p className="rounded-md border border-dashed border-line-strong px-4 py-4 text-center text-sm text-fg-3">No hints yet.</p>}
          </div>
        </div>
      </Sheet>

      {/* ─── Manage Options Dialog (Authors / Categories) ─── */}
      <Dialog
        isOpen={showManageOptionsModal}
        onClose={() => setShowManageOptionsModal(false)}
        title="Manage authors and categories"
        description="These lists fill the Author and Category menus in the challenge form."
        footer={
          <Button variant="secondary" onClick={() => setShowManageOptionsModal(false)}>
            Done
          </Button>
        }
      >
        <Tabs
          ariaLabel="Option lists"
          idPrefix="manage"
          value={manageTab}
          onChange={(id) => setManageTab(id)}
          items={[
            { id: "authors", label: "Authors", count: allAuthors.length },
            { id: "categories", label: "Categories", count: allCategories.length },
          ]}
        />

        {manageTab === "authors" && (
          <div role="tabpanel" id="manage-panel-authors" aria-labelledby="manage-tab-authors" className="space-y-3 pt-4">
            <div className="flex gap-2">
              <Input
                type="text"
                aria-label="New author name"
                placeholder="Add new custom author..."
                value={newCustomAuthorInput}
                onChange={(e) => setNewCustomAuthorInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomAuthor(newCustomAuthorInput);
                  }
                }}
              />
              <Button variant="secondary" onClick={() => addCustomAuthor(newCustomAuthorInput)} leftIcon={<Plus size={14} aria-hidden="true" />}>
                Add
              </Button>
            </div>
            <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-md border border-line">
              {allAuthors.map((author) => (
                <li key={author} className="flex items-center justify-between gap-3 py-1 pl-3.5 pr-1">
                  <span className="truncate text-sm text-fg">{author}</span>
                  <button
                    type="button"
                    onClick={() => removeAuthor(author)}
                    aria-label={`Remove ${author}`}
                    title={`Remove "${author}" from options`}
                    className="inline-flex h-10 w-10 md:h-8 md:w-8 shrink-0 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-bad/10 hover:text-bad"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
              {allAuthors.length === 0 && <li className="px-3.5 py-4 text-center text-sm text-fg-3">No authors in the list.</li>}
            </ul>
            {removedAuthors.length > 0 && (
              <div className="flex items-center justify-between gap-3 text-sm text-fg-2">
                <span>
                  {removedAuthors.length} {removedAuthors.length === 1 ? "author" : "authors"} hidden
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<RotateCcw size={13} aria-hidden="true" />}
                  onClick={() => {
                    setRemovedAuthors([]);
                    if (typeof window !== "undefined") {
                      localStorage.removeItem("exoquest_admin_removed_authors");
                    }
                    toast.success("Restored all authors");
                  }}
                >
                  Restore all
                </Button>
              </div>
            )}
          </div>
        )}

        {manageTab === "categories" && (
          <div role="tabpanel" id="manage-panel-categories" aria-labelledby="manage-tab-categories" className="space-y-3 pt-4">
            <div className="flex gap-2">
              <Input
                type="text"
                aria-label="New category name"
                placeholder="Add new custom category..."
                value={newCustomCategoryInput}
                onChange={(e) => setNewCustomCategoryInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomCategory(newCustomCategoryInput);
                  }
                }}
              />
              <Button variant="secondary" onClick={() => addCustomCategory(newCustomCategoryInput)} leftIcon={<Plus size={14} aria-hidden="true" />}>
                Add
              </Button>
            </div>
            <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-md border border-line">
              {allCategories.map((cat) => (
                <li key={cat} className="flex items-center justify-between gap-3 py-1 pl-3.5 pr-1">
                  <span className="truncate text-sm text-fg">{cat}</span>
                  <button
                    type="button"
                    onClick={() => removeCategory(cat)}
                    aria-label={`Remove ${cat}`}
                    title={`Remove "${cat}" from options`}
                    className="inline-flex h-10 w-10 md:h-8 md:w-8 shrink-0 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-bad/10 hover:text-bad"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
              {allCategories.length === 0 && <li className="px-3.5 py-4 text-center text-sm text-fg-3">No categories in the list.</li>}
            </ul>
            {removedCategories.length > 0 && (
              <div className="flex items-center justify-between gap-3 text-sm text-fg-2">
                <span>
                  {removedCategories.length} {removedCategories.length === 1 ? "category" : "categories"} hidden
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<RotateCcw size={13} aria-hidden="true" />}
                  onClick={() => {
                    setRemovedCategories([]);
                    if (typeof window !== "undefined") {
                      localStorage.removeItem("exoquest_admin_removed_categories");
                    }
                    toast.success("Restored all categories");
                  }}
                >
                  Restore all
                </Button>
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* ─── Staff Dialog ─── */}
      <Dialog
        isOpen={showStaffModal}
        onClose={() => setShowStaffModal(false)}
        title="Add a staff member"
        description="Give another ExoQuest account access to run this competition."
        footer={
          <>
            <Button variant="ghost" onClick={() => setShowStaffModal(false)}>
              Cancel
            </Button>
            <Button type="submit" form="staff-form">
              Add staff member
            </Button>
          </>
        }
      >
        <form id="staff-form" onSubmit={handleAddStaff} className="space-y-4">
          <Field label="Email" required>
            <Input
              type="email"
              required
              value={staffForm.email}
              onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
              placeholder="operator@domain.com"
              autoComplete="off"
            />
          </Field>
          <Field label="Role" required>
            <Select value={staffForm.role} onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}>
              <option value="warden">Warden: challenges, waves, announcements</option>
              <option value="event_moderator">Event moderator: anti-cheat and support</option>
            </Select>
          </Field>
          <Field label="Username" hint="Optional.">
            <Input
              type="text"
              value={staffForm.username}
              onChange={(e) => setStaffForm({ ...staffForm, username: e.target.value })}
              placeholder="e.g. warden_hex"
              autoComplete="off"
            />
          </Field>
          <Field label="Password" hint="Optional. If you set one, sign-in credentials for this competition are created right away.">
            <Input
              type="password"
              value={staffForm.password}
              onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
              placeholder="Create a password for this warden account..."
              autoComplete="new-password"
            />
          </Field>
        </form>
      </Dialog>

      {/* ─── Wave Dialog ─── */}
      <Dialog
        isOpen={showWaveModal}
        onClose={() => setShowWaveModal(false)}
        title="Schedule a wave"
        description="Set the wave name, release time, and select challenges across any domain."
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setShowWaveModal(false)}>
              Cancel
            </Button>
            <Button type="submit" form="wave-form">
              Schedule wave
            </Button>
          </>
        }
      >
        <form id="wave-form" onSubmit={handleSaveWave} className="space-y-4">
          <Field label="Name" required>
            <Input type="text" required value={waveName} onChange={(e) => setWaveName(e.target.value)} placeholder="e.g. Wave 2: Binary Exploitation" />
          </Field>
          <Field label="Release time" required>
            <Input type="datetime-local" required value={wavePublishAt} onChange={(e) => setWavePublishAt(e.target.value)} className="font-mono" />
          </Field>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-label font-medium text-fg">
                Challenges ({waveChallengeIds.length} selected)
              </span>
              {challenges.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setWaveChallengeIds(
                      waveChallengeIds.length === challenges.length
                        ? []
                        : challenges.map((c: any) => c.id)
                    )
                  }
                  className="text-xs font-medium text-signal hover:underline"
                >
                  {waveChallengeIds.length === challenges.length ? "Clear all" : "Select all"}
                </button>
              )}
            </div>
            {challenges.length === 0 ? (
              <p className="rounded-md border border-dashed border-line bg-canvas px-3 py-3 text-xs text-fg-3">
                No challenges created yet. You can still schedule the wave and add challenges later.
              </p>
            ) : (
              <div className="max-h-60 space-y-3 overflow-y-auto rounded-md border border-line bg-canvas p-3">
                {Object.entries(
                  challenges.reduce((acc: Record<string, any[]>, ch: any) => {
                    const cat = ch.category || "General";
                    if (!acc[cat]) acc[cat] = [];
                    acc[cat].push(ch);
                    return acc;
                  }, {})
                ).map(([cat, items]) => (
                  <div key={cat} className="space-y-1.5">
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-fg-3">
                      {cat} ({items.length})
                    </p>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {items.map((ch: any) => {
                        const checked = waveChallengeIds.includes(ch.id);
                        return (
                          <label
                            key={ch.id}
                            className={`flex cursor-pointer items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-xs transition ${
                              checked
                                ? "border-signal bg-signal/10 text-fg"
                                : "border-line bg-surface text-fg-2 hover:border-line-strong"
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setWaveChallengeIds((prev) =>
                                    prev.includes(ch.id)
                                      ? prev.filter((id) => id !== ch.id)
                                      : [...prev, ch.id]
                                  )
                                }
                                className="accent-signal"
                              />
                              <span className="truncate font-medium">{ch.title}</span>
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-fg-3">
                              {ch.points}pt
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      </Dialog>

      {mustChangePassword && (
        <ForceChangeCredentialsModal
          currentUsername={user?.username || "organizer"}
          onSuccess={(newUname) => {
            setMustChangePassword(false);
            if (user) {
              useAuthStore.getState().setAuth({
                ...user,
                username: newUname,
                mustChangePassword: false,
              });
            }
            loadOverview();
          }}
        />
      )}

      <UpgradePlanModal
        isOpen={upgradeModal.open}
        onClose={() => setUpgradeModal({ open: false })}
        targetPlan={upgradeModal.targetPlan}
        featureName={upgradeModal.featureName}
        onUpgrade={(plan) => {
          setUpgradeModal({ open: false });
          toast.success(`Upgrade request to ${plan.toUpperCase()} plan initiated. Our sales / billing team will contact you or process payment.`);
        }}
      />

      <Footer />
    </PageFrame>
  );
}
