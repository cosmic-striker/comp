"use client";

import { Eye, EyeOff } from "lucide-react";

interface EyeToggleButtonProps {
  visible: boolean;
  onToggle: () => void;
}

export function EyeToggleButton({ visible, onToggle }: EyeToggleButtonProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={visible ? "Hide password" : "Show password"}
      className="text-gray-500 hover:text-white transition-colors"
    >
      {visible ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );
}
