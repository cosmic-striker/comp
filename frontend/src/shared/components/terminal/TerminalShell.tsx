"use client";

import { useState, useRef, useEffect, useCallback, KeyboardEvent } from "react";
import { useAuthStore } from "@/shared/modules/auth/authStore";
import apiClient from "@/shared/lib/apiClient";
import { useFeatures } from "@/shared/lib/useFeatures";

// ─── Types ───────────────────────────────────────────────────────────────────

interface TerminalLine {
  id: number;
  text: string;
  type: "input" | "output" | "system" | "error" | "success" | "warn";
}

interface Challenge {
  id: string;
  title: string;
  category: string;
  points: number;
  difficulty: string;
  solved?: boolean;
}

// ─── Mock Filesystem ─────────────────────────────────────────────────────────

const MOCK_FS: Record<string, string[]> = {
  "~": ["challenges/", "tools/", "notes/", "README.md", ".bashrc"],
  "~/challenges": ["web/", "crypto/", "pwn/", "forensics/", "reverse/"],
  "~/challenges/web": ["xss-lab.txt", "sqli-notes.md", "csrf-poc.py"],
  "~/challenges/crypto": ["rsa-solver.py", "aes-ecb.py", "hash-crack.sh"],
  "~/challenges/pwn": ["bof-template.py", "rop-chain.py", "shellcode.asm"],
  "~/tools": ["nmap.sh", "burp-config.json", "gobuster.sh", "sqlmap.py"],
  "~/notes": ["recon.md", "exploits.md", "flags.txt"],
};

const FILE_CONTENTS: Record<string, string> = {
  "README.md": `# ExoQuest Operator Notes\n\nWelcome to your secure workspace.\n\n## Quick Reference\n- challenges/  — mission files and notes\n- tools/       — exploit scripts\n- notes/       — personal notes\n\n## Flag Format\n  EXOQ{..}\n`,
  ".bashrc": `# ExoQuest shell config\nexport PATH="$HOME/tools:$PATH"\nalias ll='ls -la'\nalias cls='clear'\n`,
  "recon.md": `# Recon Notes\n\n## Target Enumeration\n- nmap -sV -T4 <target>\n- gobuster dir -u <url> -w /wordlists/common.txt\n- whatweb <url>\n`,
  "exploits.md": `# Exploit Notes\n\n## SQL Injection\n- ' OR 1=1--\n- UNION SELECT null,null--\n\n## XSS\n- <script>alert(1)</script>\n- <img src=x onerror=alert(1)>\n`,
};

const BANNER = [
  "╔══════════════════════════════════════════════════════════════════╗",
  "║          ExoQuest SECURE SHELL  ·  v3.0.1  ·  ENCRYPTED         ║",
  "╠══════════════════════════════════════════════════════════════════╣",
  "║  Type 'help' for available commands.                             ║",
  "║  Type 'challenges' to list missions.                             ║",
  "║  Type 'status' for system diagnostics.                           ║",
  "╚══════════════════════════════════════════════════════════════════╝",
];

// ─── Component ───────────────────────────────────────────────────────────────

interface TerminalShellProps {
  /** Optional challenge ID — if provided, the terminal auto-runs `connect <id>` on mount */
  challengeId?: string;
  /** Optional className applied to the root container */
  className?: string;
  /** Called when the user triggers `exit` (only fires when onExit is provided) */
  onExit?: () => void;
}

export function TerminalShell({ challengeId, className = "", onExit }: TerminalShellProps) {
  const features = useFeatures();
  const instancesEnabled = features.challenge_instances === true;
  const { user } = useAuthStore();
  const username = user?.username || "operator";

  const [lines, setLines] = useState<TerminalLine[]>([]);
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [currentPath, setCurrentPath] = useState("~");
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [connected, setConnected] = useState(true);
  const [activeSession, setActiveSession] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const initialized = useRef(false);
  const autoConnectedRef = useRef(false);
  const idRef = useRef(1);

  // Auto-scroll
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [lines]);

  // Auto-focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Fetch real challenges from API
  useEffect(() => {
    if (!instancesEnabled) return;
    apiClient.get<Challenge[]>("/api/challenges")
      .then(({ data }) => setChallenges(data))
      .catch(() => { });
  }, [instancesEnabled]);

  const addLines = useCallback((newLines: { text: string; type: TerminalLine["type"] }[]) => {
    // Use a stable ref-based id generator to avoid duplicate keys when
    // React StrictMode or concurrent updates call this multiple times.
    setLines(old => {
      const items = newLines.map(l => ({ ...l, id: idRef.current++ }));
      return [...old, ...items];
    });
  }, []);

  // Show banner on mount
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    const bannerLines: { text: string; type: "system" | "output" | "input" }[] = BANNER.map(t => ({ text: t, type: "system" as const }));
    bannerLines.push({ text: "", type: "output" });
    bannerLines.push({ text: `  Last login: ${new Date().toUTCString()}`, type: "output" });
    bannerLines.push({ text: `  Session: ${username}@exoquest`, type: "output" });
    bannerLines.push({ text: "", type: "output" });
    // assign stable unique ids for banner lines as well
    const items = bannerLines.map(l => ({ ...l, id: idRef.current++ }));
    setLines(items);
  }, [username]);

  const getPrompt = useCallback(() => {
    const displayPath = currentPath.replace("~", username);
    return `${username}@exoquest:${displayPath}$`;
  }, [username, currentPath]);

  const getLineColor = (type: TerminalLine["type"]) => {
    switch (type) {
      case "input": return "text-white";
      case "output": return "text-gray-300";
      case "system": return "text-cyan-400";
      case "error": return "text-red-400";
      case "success": return "text-green-400";
      case "warn": return "text-yellow-400";
      default: return "text-gray-300";
    }
  };

  // ─── Command Handler ─────────────────────────────────────────────────────

  const handleCommand = useCallback((cmd: string) => {
    const trimmed = cmd.trim();
    const parts = trimmed.split(/\s+/);
    const command = parts[0]?.toLowerCase() || "";
    const args = parts.slice(1);
    const out: { text: string; type: TerminalLine["type"] }[] = [
      { text: `${getPrompt()} ${trimmed}`, type: "input" },
    ];

    switch (command) {
      case "": break;

      case "help":
        out.push(
          { text: "", type: "output" },
          { text: "  ┌─────────────────────────────────────────────────────────┐", type: "system" },
          { text: "  │  COMMAND REFERENCE                                       │", type: "system" },
          { text: "  ├──────────────────┬──────────────────────────────────────┤", type: "system" },
          { text: "  │  help             │  Show this reference                 │", type: "output" },
          { text: "  │  clear            │  Clear terminal                      │", type: "output" },
          { text: "  │  whoami           │  Current user info                   │", type: "output" },
          { text: "  │  ls [dir]         │  List directory contents             │", type: "output" },
          { text: "  │  cd <dir>         │  Change directory                    │", type: "output" },
          { text: "  │  pwd              │  Print working directory             │", type: "output" },
          { text: "  │  cat <file>       │  Display file contents               │", type: "output" },
          { text: "  │  echo <text>      │  Echo text                           │", type: "output" },
          { text: "  │  date             │  Show date/time                      │", type: "output" },
          { text: "  │  history          │  Command history                     │", type: "output" },
          { text: "  │  env              │  Show environment variables          │", type: "output" },
          { text: "  │  uname            │  System information                  │", type: "output" },
          { text: "  │  challenges       │  List all challenges from DB         │", type: "output" },
          { text: "  │  solved           │  Show your solved challenges         │", type: "output" },
          { text: "  │  connect <id>     │  Connect to challenge sandbox        │", type: "output" },
          { text: "  │  disconnect       │  Disconnect from sandbox             │", type: "output" },
          { text: "  │  status           │  System diagnostics                  │", type: "output" },
          { text: "  │  ping <host>      │  Ping a host                         │", type: "output" },
          { text: "  │  nmap <target>    │  Simulate port scan                  │", type: "output" },
          { text: "  │  decode <b64>     │  Base64 decode                       │", type: "output" },
          { text: "  │  encode <text>    │  Base64 encode                       │", type: "output" },
          { text: "  │  exit             │  Terminate session                   │", type: "output" },
          { text: "  └──────────────────┴──────────────────────────────────────┘", type: "system" },
          { text: "", type: "output" }
        );
        break;

      case "clear":
        setLines([]);
        return;

      case "whoami":
        out.push(
          { text: "", type: "output" },
          { text: `  uid=1000(${username}) gid=1000(operators) groups=1000(operators),27(sudo)`, type: "output" },
          { text: `  Level: ${user?.level ?? 1}  |  XP: ${(user?.xp ?? 0).toLocaleString()}  |  Role: ${user?.role ?? "user"}`, type: "success" },
          { text: `  Email: ${user?.email ?? "classified@exoquest.io"}`, type: "output" },
          { text: "", type: "output" }
        );
        break;

      case "uname":
        out.push(
          { text: "  ExoQuest 3.0.1-secure #1 SMP PREEMPT x86_64 GNU/Linux", type: "output" },
          { text: "", type: "output" }
        );
        break;

      case "env":
        out.push(
          { text: "", type: "output" },
          { text: `  USER=${username}`, type: "output" },
          { text: `  HOME=/home/${username}`, type: "output" },
          { text: `  SHELL=/bin/exosh`, type: "output" },
          { text: `  TERM=xterm-256color`, type: "output" },
          { text: `  PLATFORM=ExoQuest-v3`, type: "output" },
          { text: `  SESSION_ID=${Math.random().toString(36).slice(2, 10).toUpperCase()}`, type: "output" },
          { text: "", type: "output" }
        );
        break;

      case "ls": {
        const target = args[0] ? (currentPath === "~" ? `~/${args[0]}` : `${currentPath}/${args[0]}`) : currentPath;
        const files = MOCK_FS[target] ?? MOCK_FS[currentPath];
        out.push({ text: "", type: "output" });
        if (files) {
          files.forEach(f => {
            const isDir = f.endsWith("/");
            out.push({ text: `  ${isDir ? "drwxr-xr-x" : "-rw-r--r--"}  ${username}  ${f}`, type: isDir ? "system" : "output" });
          });
        } else {
          out.push({ text: `  ls: cannot access '${args[0]}': No such file or directory`, type: "error" });
        }
        out.push({ text: "", type: "output" });
        break;
      }

      case "cd": {
        const target = args[0];
        if (!target || target === "~") {
          setCurrentPath("~");
          out.push({ text: "", type: "output" });
        } else if (target === "..") {
          if (currentPath === "~") {
            out.push({ text: "  bash: cd: ..: Permission denied", type: "error" });
          } else {
            const parent = currentPath.substring(0, currentPath.lastIndexOf("/")) || "~";
            setCurrentPath(parent);
          }
          out.push({ text: "", type: "output" });
        } else {
          const clean = target.replace(/\/$/, "");
          const newPath = currentPath === "~" ? `~/${clean}` : `${currentPath}/${clean}`;
          if (MOCK_FS[newPath]) {
            setCurrentPath(newPath);
          } else {
            out.push({ text: `  bash: cd: ${target}: No such file or directory`, type: "error" });
          }
          out.push({ text: "", type: "output" });
        }
        break;
      }

      case "pwd": {
        const display = currentPath.replace("~", `/home/${username}`);
        out.push({ text: `  ${display}`, type: "output" }, { text: "", type: "output" });
        break;
      }

      case "cat": {
        const file = args.join(" ");
        if (!file) {
          out.push({ text: "  cat: missing operand", type: "error" });
        } else {
          const content = FILE_CONTENTS[file];
          if (content) {
            content.split("\n").forEach(line => out.push({ text: `  ${line}`, type: "output" }));
          } else {
            out.push({ text: `  cat: ${file}: No such file or directory`, type: "error" });
          }
        }
        out.push({ text: "", type: "output" });
        break;
      }

      case "echo":
        out.push({ text: `  ${args.join(" ")}`, type: "output" }, { text: "", type: "output" });
        break;

      case "date": {
        const now = new Date();
        out.push(
          { text: `  ${now.toString()}`, type: "output" },
          { text: `  UTC: ${now.toUTCString()}`, type: "output" },
          { text: `  Unix: ${Math.floor(now.getTime() / 1000)}`, type: "output" },
          { text: "", type: "output" }
        );
        break;
      }

      case "history":
        out.push({ text: "", type: "output" });
        if (history.length === 0) {
          out.push({ text: "  (no history)", type: "output" });
        } else {
          history.forEach((h, i) => out.push({ text: `  ${String(i + 1).padStart(4)}  ${h}`, type: "output" }));
        }
        out.push({ text: "", type: "output" });
        break;

      case "status":
        out.push(
          { text: "", type: "output" },
          { text: "  ┌─ SYSTEM DIAGNOSTICS ──────────────────────────────────┐", type: "system" },
          { text: `  │  Platform    : ExoQuest v3.0.1                         │`, type: "output" },
          { text: `  │  Connection  : ${connected ? "ENCRYPTED (TLS 1.3)" : "DISCONNECTED"}                  │`, type: connected ? "success" : "error" },
          { text: `  │  Session     : ${activeSession ?? "none"}                              │`, type: "output" },
          { text: `  │  Operator    : ${username.padEnd(20)}                  │`, type: "output" },
          { text: `  │  Challenges  : ${challenges.length} loaded from database               │`, type: "output" },
          { text: `  │  Uptime      : ${Math.floor(Math.random() * 72 + 1)}h ${Math.floor(Math.random() * 60)}m                                │`, type: "output" },
          { text: "  └────────────────────────────────────────────────────────┘", type: "system" },
          { text: "", type: "output" }
        );
        break;

      case "ping": {
        const host = args[0] || "exoquest.io";
        out.push(
          { text: "", type: "output" },
          { text: `  PING ${host}: 56 data bytes`, type: "output" },
          { text: `  64 bytes from ${host}: icmp_seq=0 ttl=64 time=${(Math.random() * 20 + 5).toFixed(2)} ms`, type: "success" },
          { text: `  64 bytes from ${host}: icmp_seq=1 ttl=64 time=${(Math.random() * 20 + 5).toFixed(2)} ms`, type: "success" },
          { text: `  64 bytes from ${host}: icmp_seq=2 ttl=64 time=${(Math.random() * 20 + 5).toFixed(2)} ms`, type: "success" },
          { text: `  --- ${host} ping statistics ---`, type: "output" },
          { text: `  3 packets transmitted, 3 received, 0% packet loss`, type: "success" },
          { text: "", type: "output" }
        );
        break;
      }

      case "nmap": {
        const target = args[0] || "10.0.0.1";
        const ports = [
          { port: 22, state: "open", service: "ssh", version: "OpenSSH 8.9" },
          { port: 80, state: "open", service: "http", version: "nginx 1.24.0" },
          { port: 443, state: "open", service: "https", version: "nginx 1.24.0" },
          { port: 3306, state: "filtered", service: "mysql", version: "" },
          { port: 8080, state: "closed", service: "http-alt", version: "" },
        ];
        out.push(
          { text: "", type: "output" },
          { text: `  Starting Nmap 7.94 ( https://nmap.org )`, type: "output" },
          { text: `  Nmap scan report for ${target}`, type: "output" },
          { text: `  Host is up (${(Math.random() * 0.01 + 0.001).toFixed(4)}s latency).`, type: "success" },
          { text: "", type: "output" },
          { text: "  PORT      STATE     SERVICE    VERSION", type: "system" },
        );
        ports.forEach(p => {
          const stateColor: TerminalLine["type"] = p.state === "open" ? "success" : p.state === "filtered" ? "warn" : "error";
          out.push({ text: `  ${String(p.port + "/tcp").padEnd(9)} ${p.state.padEnd(9)} ${p.service.padEnd(10)} ${p.version}`, type: stateColor });
        });
        out.push(
          { text: "", type: "output" },
          { text: `  Nmap done: 1 IP address (1 host up) scanned in ${(Math.random() * 3 + 1).toFixed(2)} seconds`, type: "output" },
          { text: "", type: "output" }
        );
        break;
      }

      case "decode": {
        const b64 = args.join(" ");
        if (!b64) {
          out.push({ text: "  Usage: decode <base64_string>", type: "error" });
        } else {
          try {
            const decoded = atob(b64);
            out.push({ text: `  ${decoded}`, type: "success" });
          } catch {
            out.push({ text: "  Error: invalid base64 string", type: "error" });
          }
        }
        out.push({ text: "", type: "output" });
        break;
      }

      case "encode": {
        const text = args.join(" ");
        if (!text) {
          out.push({ text: "  Usage: encode <text>", type: "error" });
        } else {
          out.push({ text: `  ${btoa(text)}`, type: "success" });
        }
        out.push({ text: "", type: "output" });
        break;
      }

      case "challenges": {
        if (challenges.length === 0) {
          out.push({ text: "  Loading challenges from database...", type: "warn" }, { text: "", type: "output" });
        } else {
          out.push(
            { text: "", type: "output" },
            { text: `  ${challenges.length} challenges loaded from database`, type: "system" },
            { text: "", type: "output" },
            { text: "  ┌──────────────────────────────┬────────────┬───────┬────────────┬────────┐", type: "system" },
            { text: "  │ Title                        │ Category   │ Pts   │ Difficulty │ Status │", type: "system" },
            { text: "  ├──────────────────────────────┼────────────┼───────┼────────────┼────────┤", type: "system" },
          );
          challenges.forEach(c => {
            const status = c.solved ? "✓ DONE" : "OPEN  ";
            const type: TerminalLine["type"] = c.solved ? "success" : "output";
            out.push({
              text: `  │ ${c.title.slice(0, 28).padEnd(28)} │ ${c.category.padEnd(10)} │ ${String(c.points).padEnd(5)} │ ${c.difficulty.padEnd(10)} │ ${status} │`,
              type,
            });
          });
          out.push(
            { text: "  └──────────────────────────────┴────────────┴───────┴────────────┴────────┘", type: "system" },
            { text: "", type: "output" },
            { text: "  Use 'connect <challenge-title>' to start a sandbox session.", type: "system" },
            { text: "", type: "output" }
          );
        }
        break;
      }

      case "solved": {
        const solvedList = challenges.filter(c => c.solved);
        if (solvedList.length === 0) {
          out.push({ text: "  No solved challenges yet. Run 'challenges' to see available missions.", type: "warn" });
        } else {
          out.push({ text: "", type: "output" }, { text: `  Solved: ${solvedList.length}/${challenges.length}`, type: "success" }, { text: "", type: "output" });
          solvedList.forEach(c => out.push({ text: `  ✓  ${c.title.padEnd(30)} [${c.category}] +${c.points}pts`, type: "success" }));
        }
        out.push({ text: "", type: "output" });
        break;
      }

      case "connect": {
        const query = args.join(" ").toLowerCase();
        if (!query) {
          out.push({ text: "  Usage: connect <challenge-title-or-id>", type: "error" }, { text: "", type: "output" });
          break;
        }
        const match = challenges.find(c => c.id.toLowerCase().includes(query) || c.title.toLowerCase().includes(query));
        if (match) {
          const sessionId = `${match.id.slice(0, 6)}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
          setActiveSession(sessionId);
          out.push(
            { text: "", type: "output" },
            { text: `  [*] Resolving challenge endpoint...`, type: "warn" },
            { text: `  [*] Allocating sandbox container...`, type: "warn" },
            { text: `  [+] Container ID: ${sessionId}`, type: "success" },
            { text: `  [+] Challenge: ${match.title} [${match.category} · ${match.points}pts · ${match.difficulty}]`, type: "success" },
            { text: `  [+] Sandbox environment ready`, type: "success" },
            { text: `  [+] Session timer: 60:00`, type: "success" },
            { text: "", type: "output" },
            { text: `  Connected to ${match.title}. Use 'disconnect' to end session.`, type: "system" },
            { text: "", type: "output" }
          );
        } else {
          out.push({ text: `  connect: no challenge matching '${query}'`, type: "error" }, { text: "  Run 'challenges' to see available IDs.", type: "output" }, { text: "", type: "output" });
        }
        break;
      }

      case "disconnect":
        if (activeSession) {
          out.push(
            { text: "", type: "output" },
            { text: `  [*] Terminating session ${activeSession}...`, type: "warn" },
            { text: `  [+] Container stopped. Resources freed.`, type: "success" },
            { text: "", type: "output" }
          );
          setActiveSession(null);
        } else {
          out.push({ text: "  No active session.", type: "warn" }, { text: "", type: "output" });
        }
        break;

      case "exit":
        out.push(
          { text: "", type: "output" },
          { text: "  ╔══════════════════════════════════════════╗", type: "error" },
          { text: "  ║   SESSION TERMINATED                     ║", type: "error" },
          { text: "  ║   Stay sharp, Operator.                  ║", type: "error" },
          { text: "  ╚══════════════════════════════════════════╝", type: "error" },
          { text: "", type: "output" }
        );
        setConnected(false);
        if (onExit) {
          setTimeout(onExit, 600);
        }
        break;

      default:
        out.push(
          { text: `  bash: ${command}: command not found`, type: "error" },
          { text: "  Type 'help' for available commands.", type: "output" },
          { text: "", type: "output" }
        );
    }

    addLines(out);
  }, [addLines, challenges, connected, currentPath, getPrompt, history, activeSession, onExit, user, username]);

  // Auto-run `connect <challengeId>` if provided (once per mount)
  useEffect(() => {
    if (challengeId && !autoConnectedRef.current) {
      autoConnectedRef.current = true;
      handleCommand(`connect ${challengeId}`);
    }
  }, [challengeId, handleCommand]);

  // ─── Input Handling ──────────────────────────────────────────────────────

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const cmd = input;
      if (cmd.trim()) setHistory(prev => [...prev, cmd]);
      setHistoryIndex(-1);
      handleCommand(cmd);
      setInput("");
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!history.length) return;
      const idx = historyIndex === -1 ? history.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(idx);
      setInput(history[idx]);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (historyIndex === -1) return;
      const idx = historyIndex + 1;
      if (idx >= history.length) { setHistoryIndex(-1); setInput(""); }
      else { setHistoryIndex(idx); setInput(history[idx]); }
    } else if (e.key === "Tab") {
      e.preventDefault();
      // Tab completion for commands
      const cmds = ["help", "clear", "whoami", "ls", "cd", "pwd", "cat", "echo", "date", "history", "env", "uname", "challenges", "solved", "connect", "disconnect", "status", "ping", "nmap", "decode", "encode", "exit"];
      const partial = input.toLowerCase();
      const match = cmds.find(c => c.startsWith(partial) && c !== partial);
      if (match) setInput(match);
    }
  };

  // ─── Render ──────────────────────────────────────────────────────────────

  if (!instancesEnabled) return null;

  return (
    <div className={`flex h-full flex-col bg-[#0a0e14] ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 bg-[#0a0e14] px-6 py-2.5 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-red-500/80" />
            <span className="h-3 w-3 rounded-full bg-yellow-500/80" />
            <span className="h-3 w-3 rounded-full bg-green-500/80" />
          </div>
          <span className="font-mono text-xs font-bold tracking-widest text-gray-400 uppercase">
            ExoQuest SHELL <span className="text-purple-400">v3.0.1</span>
          </span>
          {activeSession && (
            <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
              SESSION: {activeSession}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className={`flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] uppercase tracking-wider ${connected ? "border-green-500/20 bg-green-500/5 text-green-400" : "border-red-500/20 bg-red-500/5 text-red-400"}`}>
            <span className={`relative flex h-1.5 w-1.5 ${connected ? "" : "opacity-50"}`}>
              {connected && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" />}
              <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${connected ? "bg-green-500" : "bg-red-500"}`} />
            </span>
            {connected ? "Encrypted" : "Disconnected"}
          </span>
          <span className="hidden sm:inline font-mono text-[10px] text-gray-600">
            {challenges.length} challenges loaded
          </span>
          <button
            onClick={() => { setLines([]); inputRef.current?.focus(); }}
            className="rounded border border-white/10 bg-white/5 px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-gray-400 transition-colors hover:border-white/20 hover:text-white"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Output */}
      <div
        ref={scrollRef}
        onClick={() => inputRef.current?.focus()}
        className="flex-1 overflow-y-auto px-6 py-4 cursor-text"
      >
        <div className="font-mono text-[13px] leading-6">
          {lines.map(line => (
            <div key={line.id} className={`${getLineColor(line.type)} whitespace-pre-wrap break-all`}>
              {line.text || "\u00A0"}
            </div>
          ))}
        </div>
      </div>

      {/* Input */}
      <div className="border-t border-white/10 bg-[#080b10] px-6 py-3 shrink-0">
        <div className="flex items-center gap-2 font-mono text-sm">
          <span className="shrink-0 text-purple-400 select-none">{getPrompt()}</span>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={!connected}
            className="flex-1 bg-transparent text-white caret-green-400 outline-none placeholder:text-gray-700 disabled:opacity-40"
            spellCheck={false}
            autoComplete="off"
            autoFocus
          />
          <span className="hidden text-gray-600 text-xs sm:inline select-none">
            ↑↓ history · Tab complete
          </span>
        </div>
      </div>
    </div>
  );
}
