"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Identity } from "../lib/api";
import { refreshAll } from "../lib/data";
import { messageFor } from "../lib/messages";
import type { NoticeTarget, Pulse, Section, Tone } from "../lib/resources";
import { haptic, markDirty } from "../lib/telegram";

export type Tab = "home" | "orders" | "wallet" | "tickets" | "payments" | "more";

export type Screen =
  | { readonly kind: "order"; readonly id: string }
  | { readonly kind: "orderNew" }
  | { readonly kind: "payment"; readonly id: string }
  | { readonly kind: "topup"; readonly amount?: string }
  | { readonly kind: "ticket"; readonly id: string }
  | { readonly kind: "ticketNew" }
  | { readonly kind: "customer"; readonly id: string }
  | { readonly kind: "section"; readonly section: Section }
  | { readonly kind: "service"; readonly id: string | null }
  | { readonly kind: "sessionNew" }
  | { readonly kind: "proxy" }
  | { readonly kind: "destination" }
  | { readonly kind: "notifications" }
  | { readonly kind: "account" };

export interface ToastAction {
  readonly label: string;
  readonly run: () => void;
}

export interface AppContextValue {
  readonly identity: Identity;
  readonly staff: boolean;
  readonly tab: Tab;
  readonly pulse: Pulse | null;
  setTab(tab: Tab): void;
  push(screen: Screen): void;
  pop(): void;
  replace(screen: Screen): void;
  toast(message: string, tone?: Tone, action?: ToastAction): void;
  openTarget(target: NoticeTarget): void;
  openSection(section: Section): void;
  signOut(): void;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (value === null) {
    throw new Error("useApp outside AppContext");
  }
  return value;
}

export interface Action {
  readonly busy: boolean;
  run<T>(work: () => Promise<T>, done?: { readonly success?: string; readonly then?: (value: T) => void }): Promise<void>;
}

/** Runs one mutation at a time with haptics, a toast and a refresh of what is on screen. */
export function useAction(): Action {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async <T,>(work: () => Promise<T>, done?: { readonly success?: string; readonly then?: (value: T) => void }) => {
      if (busy) {
        return;
      }
      setBusy(true);
      try {
        const value = await work();
        haptic.success();
        if (done?.success !== undefined) {
          toast(done.success, "positive");
        }
        refreshAll();
        done?.then?.(value);
      } catch (error) {
        haptic.error();
        toast(messageFor(error), "negative");
      } finally {
        setBusy(false);
      }
    },
    [busy, toast],
  );
  return { busy, run };
}

/** Keeps Telegram's close confirmation on while the form holds input. */
export function useDirty(dirty: boolean): void {
  useEffect(() => markDirty(dirty), [dirty]);
}
