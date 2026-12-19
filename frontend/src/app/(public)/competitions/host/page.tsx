"use client";

import { useEffect } from "react";

export default function CompetitionsHostRedirect() {
  useEffect(() => {
    const configHostUrl = process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL
      ? `${process.env.NEXT_PUBLIC_COMPETITIONS_CONFIG_URL}/host`
      : "http://localhost:3006/host";
    window.location.href = configHostUrl;
  }, []);

  return null;
}
