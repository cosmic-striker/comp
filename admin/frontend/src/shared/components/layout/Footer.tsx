"use client";

import { Container } from "./Container";
import { useLegalModal } from "../legal/LegalModalContext";

function LinkedinIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
    </svg>
  );
}

function InstagramIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

function GithubIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
    </svg>
  );
}

function WebsiteIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
      <path d="M2 12h20" />
    </svg>
  );
}

export function Footer() {
  const { openTerms, openPrivacy, openRefund } = useLegalModal();

  const socialLinks = [
    {
      name: "LinkedIn",
      href: "https://www.linkedin.com/company/exploitxorg",
      icon: LinkedinIcon,
    },
    {
      name: "Instagram",
      href: "https://www.instagram.com/exploitxorg/",
      icon: InstagramIcon,
    },
    {
      name: "GitHub",
      href: "https://github.com/ExploitX-org",
      icon: GithubIcon,
    },
    {
      name: "Website",
      href: "https://www.exploitx.org/",
      icon: WebsiteIcon,
    },
  ];
  const isProd = process.env.NODE_ENV === "production";
  const practicesUrl = (
    process.env.NEXT_PUBLIC_PRACTICES_URL ||
    process.env.NEXT_PUBLIC_MAIN_URL ||
    (isProd ? "https://practices.exoquest.dev" : "http://localhost:3001")
  ).replace(/\/$/, "");
  const landingUrl = (
    process.env.NEXT_PUBLIC_LANDING_PAGE_URL ||
    (isProd ? "https://exoquest.dev" : "http://localhost:3000")
  ).replace(/\/$/, "");

  const links = [
    { label: "About", href: `${landingUrl}/#about` },
    { label: "Rankings", href: `${practicesUrl}/rankings` },
    { label: "Challenges", href: `${practicesUrl}/challenges` },
    { label: "Help", href: `${practicesUrl}/help` },
  ];

  const legal = "rounded text-xs text-fg-3 transition-colors hover:text-fg focus-visible:outline-offset-2";

  return (
    <footer className="mt-auto border-t border-line">
      <Container className="flex flex-col gap-4 py-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <p className="text-xs text-fg-3">
            &copy; {new Date().getFullYear()} ExoQuest · Supported by ExploitX
          </p>
          <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <button type="button" onClick={openTerms} className={legal}>
              Terms of Service
            </button>
            <button type="button" onClick={openPrivacy} className={legal}>
              Privacy Policy
            </button>
            <button type="button" onClick={openRefund} className={legal}>
              Refund Policy
            </button>
          </nav>
        </div>

        <div className="-ml-2 flex items-center gap-1 sm:ml-0 sm:-mr-2">
          {socialLinks.map((social) => {
            const Icon = social.icon;
            return (
              <a
                key={social.name}
                href={social.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${social.name} (opens in a new tab)`}
                title={social.name}
                className="inline-flex h-10 w-10 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-raised hover:text-fg"
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </a>
            );
          })}
        </div>
      </Container>
    </footer>
  );
}
