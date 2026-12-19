"use client";

import { ReactNode } from "react";
import { Tabs, TabItem } from "../ui/Tabs";

interface ConsoleNavProps<T extends string> {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  /** Ids used by the content panel: `${panelPrefix}-panel-${id}`. */
  panelPrefix: string;
}

/**
 * Console section navigation: a sticky vertical rail from lg up,
 * a horizontally scrolling underline tab strip below that.
 */
export function ConsoleNav<T extends string>({ items, value, onChange, panelPrefix }: ConsoleNavProps<T>) {
  return (
    <>
      <div className="-mx-4 px-4 sm:-mx-6 sm:px-6 lg:hidden">
        <Tabs items={items} value={value} onChange={onChange} ariaLabel="Console sections" idPrefix={`${panelPrefix}-m`} panelPrefix={panelPrefix} />
      </div>
      <nav aria-label="Console sections" className="hidden lg:block">
        <div className="sticky top-20">
          <Tabs
            items={items}
            value={value}
            onChange={onChange}
            ariaLabel="Console sections"
            idPrefix={panelPrefix}
            orientation="vertical"
            appearance="rail"
          />
        </div>
      </nav>
    </>
  );
}

export function ConsolePanel({ id, panelPrefix, children }: { id: string; panelPrefix: string; children: ReactNode }) {
  return (
    <div role="tabpanel" id={`${panelPrefix}-panel-${id}`} aria-labelledby={`${panelPrefix}-tab-${id}`} tabIndex={-1} className="min-w-0 outline-none">
      {children}
    </div>
  );
}
