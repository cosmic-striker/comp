// frontend/exoquest-competition/src/app/layout.tsx
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { ToasterProvider } from "@/shared/components/ui/ToasterProvider";
import { AuthGuard } from "@/shared/components/auth/AuthGuard";
import { LegalModalProvider } from "@/shared/components/legal/LegalModalContext";
import { NotificationSocketProvider } from "@/shared/modules/notifications/NotificationSocketProvider";

const rawSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
const SITE_URL = rawSiteUrl && (rawSiteUrl.startsWith("http://") || rawSiteUrl.startsWith("https://"))
  ? rawSiteUrl
  : "https://competitions.exoquest.dev";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "ExoQuest Competitions — Live CTF Tournaments & Cyber Contests",
    template: "%s | ExoQuest CTF Competitions",
  },
  description:
    "Compete in live Capture The Flag (CTF) tournaments and cybersecurity competitions. Form teams, solve real-time challenges, and dominate dynamic scoreboards on ExoQuest.",
  applicationName: "ExoQuest",
  keywords: [
    "cybersecurity competitions",
    "CTF tournaments",
    "live CTF competitions",
    "Capture The Flag contest",
    "team hacking events",
    "cyber range tournament",
    "CTF scoreboard",
    "ethical hacking competitions",
    "upcoming CTF events",
    "competitive cybersecurity",
    "jeopardy CTF competition",
    "CTF platform for teams",
    "collegiate CTF",
    "cyber defense challenge",
  ],
  authors: [{ name: "ExoQuest Team" }],
  creator: "ExoQuest",
  publisher: "ExoQuest",
  alternates: {
    canonical: "/competitions",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    siteName: "ExoQuest Competitions",
    title: "ExoQuest Competitions — Live CTF Tournaments & Cyber Contests",
    description:
      "Live Capture The Flag tournaments, real-time scoreboards, and competitive cybersecurity arenas.",
    images: [{ url: "/og/default.png", width: 1200, height: 630, alt: "ExoQuest CTF Competitions" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "ExoQuest Competitions — Live CTF Tournaments & Cyber Contests",
    description:
      "Live Capture The Flag tournaments, real-time scoreboards, and competitive cybersecurity arenas.",
    images: ["/og/default.png"],
  },
  icons: { icon: "/favicon.ico" },
};

export const viewport: Viewport = {
  themeColor: "#08090d",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className="dark scroll-smooth"
      suppressHydrationWarning
    >
      <body className="bg-background text-white antialiased" suppressHydrationWarning>
        <LegalModalProvider>
          <AuthGuard>{children}</AuthGuard>
          <ToasterProvider />
          <NotificationSocketProvider />
        </LegalModalProvider>
      </body>
    </html>
  );
}
