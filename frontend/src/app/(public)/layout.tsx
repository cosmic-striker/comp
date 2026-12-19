import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    default: "ExoQuest",
    template: "%s | ExoQuest",
  },
  description:
    "ExoQuest is a next-generation CTF and cybersecurity learning platform with hands-on challenges, secure-coding labs, competitions, and team play.",
  openGraph: {
    type: "website",
    siteName: "ExoQuest",
    title: "ExoQuest",
    description:
      "Hands-on cybersecurity challenges, secure-coding labs, and team competitions.",
  },
  twitter: { card: "summary_large_image" },
  robots: { index: true, follow: true },
};

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
