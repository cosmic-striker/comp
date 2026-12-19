"use client";

import { Check } from "lucide-react";
import { Dialog } from "../ui/Dialog";
import { Button } from "../ui/Button";

interface UpgradePlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetPlan?: "pro" | "enterprise";
  featureName?: string;
  onUpgrade?: (plan: "pro" | "enterprise") => void;
}

export function UpgradePlanModal({
  isOpen,
  onClose,
  targetPlan = "pro",
  featureName = "This advanced feature",
  onUpgrade,
}: UpgradePlanModalProps) {
  const planName = targetPlan === "pro" ? "Pro" : "Enterprise";
  const rows: Array<[string, React.ReactNode]> = [
    ["Event duration", targetPlan === "pro" ? "Up to 50 hours" : "Up to 100 hours"],
    ["Wave releases", targetPlan === "pro" ? "10 waves" : "Unlimited waves"],
    ["Anti-cheat monitoring", <Included key="ac" />],
    ["Custom subdomain", <Included key="sd" />],
    ["Data export", <Included key="de" />],
  ];

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title={`${featureName} needs the ${planName} plan`}
      description={
        onUpgrade
          ? `Upgrade to ${planName} to use it. Here’s what the plan includes.`
          : `This competition’s plan doesn’t include it. Here’s what ${planName} adds.`
      }
      footer={
        onUpgrade ? (
        <>
          <Button variant="ghost" onClick={onClose}>
            Not now
          </Button>
          <Button
            onClick={() => {
              if (onUpgrade) onUpgrade(targetPlan);
              onClose();
            }}
          >
            Upgrade to {planName}
          </Button>
        </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      <div className="overflow-hidden rounded-md border border-line">
        <div className="flex items-center justify-between bg-canvas px-3.5 py-2.5 text-xs text-fg-3">
          <span>{planName} includes</span>
          <span className="font-mono tabular-nums text-fg-2">{targetPlan === "pro" ? "₹15,000" : "₹120,000+"}</span>
        </div>
        <dl className="divide-y divide-line">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-sm">
              <dt className="text-fg-2">{label}</dt>
              <dd className="text-fg">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Dialog>
  );
}

function Included() {
  return (
    <span className="inline-flex items-center gap-1.5 text-ok">
      <Check size={14} aria-hidden="true" />
      Included
    </span>
  );
}
