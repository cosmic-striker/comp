"use client";

import { Toaster } from "react-hot-toast";

export function ToasterProvider() {
  return (
    <Toaster
      position="bottom-right"
      gutter={8}
      toastOptions={{
        duration: 3500,
        style: {
          background: "var(--color-raised)",
          color: "var(--color-fg)",
          border: "1px solid var(--color-line-strong)",
          borderRadius: "6px",
          fontSize: "13px",
          lineHeight: "1.45",
          padding: "10px 12px",
          maxWidth: "380px",
          boxShadow: "var(--shadow-float)",
        },
        success: {
          iconTheme: { primary: "#3fb97a", secondary: "#161a1f" },
        },
        error: {
          iconTheme: { primary: "#e5534b", secondary: "#161a1f" },
          duration: 5000,
        },
      }}
    />
  );
}
