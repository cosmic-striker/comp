import type { ReactNode } from "react";
import "./arena.css";
import { ArenaScope } from "@/shared/components/competitions/ui/ArenaScope";

/**
 * Presentation scope for the participant competition pages.
 * Adds no behaviour: it only marks the subtree (and <body>, for portals)
 * so arena.css can apply the competition type and colour system.
 */
export default function CompetitionIdLayout({ children }: { children: ReactNode }) {
  return <ArenaScope>{children}</ArenaScope>;
}
