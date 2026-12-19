"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { StickyNote, X, Save, Loader2, GripVertical } from "lucide-react";
import apiClient from "@/shared/lib/apiClient";
import { useAuthStore } from "@/shared/modules/auth/authStore";
import { useFeatures } from "@/shared/lib/useFeatures";

export const GlobalNotepad = React.memo(function GlobalNotepad() {
  const features = useFeatures();
  const notepadEnabled = features.notepad === true;
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Position state for the draggable floating button
  const [btnPos, setBtnPos] = useState<{ x: number; y: number } | null>(null);
  const isDraggingBtn = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0, btnX: 0, btnY: 0, moved: false });

  // Position state for the notepad window panel
  const [panelPos, setPanelPos] = useState<{ x: number; y: number } | null>(null);
  const isDraggingPanel = useRef(false);
  const panelDragStartRef = useRef({ x: 0, y: 0, panelX: 0, panelY: 0 });

  useEffect(() => {
    setMounted(true);
    // Restore button position from localStorage if available
    try {
      const saved = localStorage.getItem("exo_notepad_btn_pos");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.x === "number" && typeof parsed.y === "number") {
          const clampedX = Math.max(12, Math.min(window.innerWidth - 64, parsed.x));
          const clampedY = Math.max(12, Math.min(window.innerHeight - 64, parsed.y));
          setBtnPos({ x: clampedX, y: clampedY });
        }
      }
    } catch {
      /* fallback to default */
    }
  }, []);

  // Default position: bottom-right
  const currentBtnPos = btnPos || (mounted ? { x: window.innerWidth - 72, y: window.innerHeight - 72 } : { x: 0, y: 0 });

  useEffect(() => {
    const handleResize = () => {
      setBtnPos((prev) => {
        if (!prev) return null;
        return {
          x: Math.max(12, Math.min(window.innerWidth - 64, prev.x)),
          y: Math.max(12, Math.min(window.innerHeight - 64, prev.y)),
        };
      });
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Fetch notepad content on first open
  useEffect(() => {
    if (notepadEnabled && open && !loaded && isAuthenticated) {
      apiClient
        .get("/api/notepad")
        .then(({ data }) => {
          setContent(data.content || "");
          setLastSaved(data.updatedAt);
          setLoaded(true);
        })
        .catch(() => setLoaded(true));
    }
  }, [open, loaded, isAuthenticated, notepadEnabled]);

  const autoSave = useCallback(() => {
    if (!notepadEnabled || !isAuthenticated || !loaded) return;
    setSaving(true);
    apiClient
      .put("/api/notepad", { content })
      .then(({ data }) => setLastSaved(data.updatedAt))
      .catch(() => {})
      .finally(() => setSaving(false));
  }, [content, isAuthenticated, loaded, notepadEnabled]);

  useEffect(() => {
    if (!notepadEnabled || !loaded || !isAuthenticated) return;
    const timer = setTimeout(autoSave, 2000);
    return () => clearTimeout(timer);
  }, [content, autoSave, loaded, isAuthenticated, notepadEnabled]);

  // Button Drag Handlers (Next.js DevIndicators style)
  const handleBtnPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    isDraggingBtn.current = true;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      btnX: currentBtnPos.x,
      btnY: currentBtnPos.y,
      moved: false,
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    document.body.style.userSelect = "none";
  };

  const handleBtnPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isDraggingBtn.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;

    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      dragStartRef.current.moved = true;
    }

    if (dragStartRef.current.moved) {
      const newX = Math.max(12, Math.min(window.innerWidth - 64, dragStartRef.current.btnX + dx));
      const newY = Math.max(12, Math.min(window.innerHeight - 64, dragStartRef.current.btnY + dy));
      setBtnPos({ x: newX, y: newY });
    }
  };

  const handleBtnPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isDraggingBtn.current) return;
    isDraggingBtn.current = false;
    document.body.style.userSelect = "";

    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }

    if (dragStartRef.current.moved) {
      try {
        const finalPos = {
          x: Math.max(12, Math.min(window.innerWidth - 64, dragStartRef.current.btnX + (e.clientX - dragStartRef.current.x))),
          y: Math.max(12, Math.min(window.innerHeight - 64, dragStartRef.current.btnY + (e.clientY - dragStartRef.current.y))),
        };
        localStorage.setItem("exo_notepad_btn_pos", JSON.stringify(finalPos));
      } catch {
        /* ignore */
      }
    } else {
      setOpen((prev) => !prev);
    }
  };

  // Panel Drag Handlers
  const calculateDefaultPanelPos = () => {
    const pWidth = 384;
    const pHeight = 360;
    let x = currentBtnPos.x - pWidth + 48;
    let y = currentBtnPos.y - pHeight - 12;

    if (x < 12) x = currentBtnPos.x;
    if (x + pWidth > window.innerWidth - 12) x = window.innerWidth - pWidth - 12;
    if (y < 12) y = currentBtnPos.y + 60;
    if (y + pHeight > window.innerHeight - 12) y = window.innerHeight - pHeight - 12;

    return { x: Math.max(12, x), y: Math.max(12, y) };
  };

  const currentPanelPos = panelPos || calculateDefaultPanelPos();

  const handlePanelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isDraggingPanel.current = true;
    panelDragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panelX: currentPanelPos.x,
      panelY: currentPanelPos.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    document.body.style.userSelect = "none";
  };

  const handlePanelPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingPanel.current) return;
    const dx = e.clientX - panelDragStartRef.current.x;
    const dy = e.clientY - panelDragStartRef.current.y;
    const newX = Math.max(12, Math.min(window.innerWidth - 396, panelDragStartRef.current.panelX + dx));
    const newY = Math.max(12, Math.min(window.innerHeight - 380, panelDragStartRef.current.panelY + dy));
    setPanelPos({ x: newX, y: newY });
  };

  const handlePanelPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingPanel.current) return;
    isDraggingPanel.current = false;
    document.body.style.userSelect = "";
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  if (!notepadEnabled || !isAuthenticated || !mounted) return null;

  return createPortal(
    <>
      {/* Draggable Floating Button (Next.js devIndicators style) */}
      <button
        onPointerDown={handleBtnPointerDown}
        onPointerMove={handleBtnPointerMove}
        onPointerUp={handleBtnPointerUp}
        style={{
          left: `${currentBtnPos.x}px`,
          top: `${currentBtnPos.y}px`,
          touchAction: "none",
        }}
        className={`fixed z-[9999] flex h-12 w-12 items-center justify-center rounded-full shadow-md transition-shadow cursor-grab active:cursor-grabbing select-none ${
          open
            ? "bg-purple-600 text-white border border-purple-400"
            : "bg-[#0d1117] border border-white/20 text-gray-300 hover:text-white hover:border-purple-500/50"
        }`}
        title="Draggable Notepad (Drag anywhere on screen)"
      >
        <StickyNote size={20} />
      </button>

      {/* Draggable Notepad Panel */}
      {open && (
        <div
          style={{
            left: `${currentPanelPos.x}px`,
            top: `${currentPanelPos.y}px`,
          }}
          className="fixed z-[9998] w-96 rounded-2xl border border-white/15 bg-[#0d1117]/95 backdrop-blur-md shadow-[0_10px_40px_rgba(0,0,0,0.8)] animate-fade-in"
        >
          {/* Header & Drag Handle */}
          <div
            onPointerDown={handlePanelPointerDown}
            onPointerMove={handlePanelPointerMove}
            onPointerUp={handlePanelPointerUp}
            style={{ touchAction: "none" }}
            className="flex items-center justify-between border-b border-white/10 px-4 py-3 cursor-grab active:cursor-grabbing select-none bg-white/[0.02]"
          >
            <div className="flex items-center gap-2">
              <GripVertical size={14} className="text-gray-500" />
              <StickyNote size={14} className="text-purple-400" />
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-white">Notepad</span>
            </div>

            <div className="flex items-center gap-2">
              {saving && <Loader2 size={12} className="animate-spin text-purple-400" />}
              {lastSaved && !saving && (
                <span className="font-mono text-[9px] text-gray-500">
                  Saved {new Date(lastSaved).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-gray-400 hover:text-white transition-colors cursor-pointer p-0.5"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value.slice(0, 1000))}
            maxLength={1000}
            className="w-full h-72 resize-none bg-transparent p-4 font-mono text-sm text-gray-200 outline-none placeholder:text-gray-600"
            placeholder={"Write notes, paste flags, track progress...\n\nSupports plain text. Auto-saves after 2s."}
            spellCheck={false}
          />

          <div className="flex items-center justify-between border-t border-white/10 px-4 py-2 bg-white/[0.02]">
            <span className="font-mono text-[9px] text-gray-500">{content.length} / 1,000 chars</span>
            <button
              type="button"
              onClick={autoSave}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-lg border border-purple-500/30 bg-purple-500/10 px-2.5 py-1 text-[10px] font-bold text-purple-300 hover:bg-purple-500/20 transition-all disabled:opacity-50 cursor-pointer"
            >
              <Save size={10} />
              Save
            </button>
          </div>
        </div>
      )}
    </>
  , document.body);
});
