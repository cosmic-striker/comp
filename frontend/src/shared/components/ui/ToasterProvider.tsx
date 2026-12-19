"use client";

import { Toaster } from "react-hot-toast";

export function ToasterProvider() {
  return (
    <Toaster
      position="top-right"
      toastOptions={{
        duration: 3000,
        style: {
          background: "#0d1117",
          color: "#e2e8f0",
          border: "1px solid rgba(255,255,255,0.1)",
          borderRadius: "12px",
          fontSize: "13px",
          padding: "12px 16px",
        },
        success: {
          iconTheme: { primary: "#22c55e", secondary: "#0d1117" },
        },
        error: {
          iconTheme: { primary: "#ef4444", secondary: "#0d1117" },
          duration: 4000,
        },
      }}
    />
  );
}
