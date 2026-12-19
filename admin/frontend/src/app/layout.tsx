import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { ToasterProvider } from "@/shared/components/ui/ToasterProvider";
import { LegalModalProvider } from "@/shared/components/legal/LegalModalContext";

const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-sans",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "ExoQuest | Host Your CTF & Tournament Command Center",
    template: "%s | ExoQuest CTF",
  },
  description:
    "Launch, customize, and manage competitive CTF hackathons, custom subdomains, and dynamic Docker challenges.",
};

export const viewport: Viewport = {
  themeColor: "#0b0d10",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`dark ${plexSans.variable} ${plexMono.variable}`} suppressHydrationWarning>
      <body className="bg-canvas text-fg antialiased" suppressHydrationWarning>
        <LegalModalProvider>
          {children}
          <ToasterProvider />
        </LegalModalProvider>
      </body>
    </html>
  );
}
