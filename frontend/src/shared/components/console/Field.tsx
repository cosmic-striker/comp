"use client";

import { Children, ReactElement, ReactNode, cloneElement, isValidElement, useId } from "react";
import { cn } from "@/shared/lib/cn";

interface FieldProps {
  label: ReactNode;
  /** Optional element shown at the right end of the label row (e.g. a "Manage" link). */
  labelAside?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  className?: string;
  /** When the control is nested inside a wrapper, pass its id here; the child is then left untouched. */
  controlId?: string;
  /** A single control. It receives id, aria-describedby and aria-invalid. */
  children: ReactNode;
}

/** Visible label + control + hint/error, wired together for assistive tech. */
export function Field({ label, labelAside, hint, error, required, className, controlId, children }: FieldProps) {
  const autoId = useId();
  const child = Children.only(children);
  const childId = controlId ?? (isValidElement(child) ? ((child.props as { id?: string }).id ?? autoId) : autoId);
  const hintId = hint ? `${childId}-hint` : undefined;
  const errorId = error ? `${childId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  const control = !controlId && isValidElement(child)
    ? cloneElement(child as ReactElement<Record<string, unknown>>, {
        id: childId,
        "aria-describedby": describedBy,
        "aria-invalid": error ? true : (child.props as Record<string, unknown>)["aria-invalid"],
        "aria-required": required || undefined,
      })
    : child;

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={childId} className="text-label font-medium text-fg">
          {label}
          {required && (
            <span className="ml-1 font-normal text-fg-3">
              <span aria-hidden="true">*</span>
              <span className="sr-only">(required)</span>
            </span>
          )}
        </label>
        {labelAside}
      </div>
      {control}
      {hint && !error && (
        <p id={hintId} className="text-xs leading-relaxed text-fg-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs leading-relaxed text-bad">
          {error}
        </p>
      )}
    </div>
  );
}

interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  id?: string;
}

/** On/off control (role=switch) with its label and optional description. */
export function Switch({ checked, onCheckedChange, label, description, disabled, id }: SwitchProps) {
  const autoId = useId();
  const switchId = id ?? autoId;
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={switchId} className="text-label font-medium text-fg cursor-pointer">
          {label}
        </label>
        {description && <p id={`${switchId}-desc`} className="mt-0.5 text-xs leading-relaxed text-fg-3">{description}</p>}
      </div>
      <button
        type="button"
        id={switchId}
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? `${switchId}-desc` : undefined}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150",
          "before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-['']",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal disabled:opacity-45",
          checked ? "border-signal bg-signal" : "border-line-strong bg-raised"
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "inline-block h-3.5 w-3.5 rounded-full transition-transform duration-150",
            checked ? "translate-x-[18px] bg-on-signal" : "translate-x-[2px] bg-fg-3"
          )}
        />
      </button>
    </div>
  );
}

/** Groups related fields under a heading, like a settings section. */
export function FieldGroup({ title, description, children, className }: { title: ReactNode; description?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <fieldset className={cn("min-w-0 space-y-4", className)}>
      <div>
        <legend className="text-base font-semibold text-fg">{title}</legend>
        {description && <p className="mt-1 text-sm text-fg-2">{description}</p>}
      </div>
      {children}
    </fieldset>
  );
}
