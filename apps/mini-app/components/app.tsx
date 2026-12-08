"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Identity } from "../lib/api";
import { refreshAll } from "../lib/data";
import { dayLabel } from "../lib/format";
import { followPulse } from "../lib/pulse";
import { parseTarget, type NoticeTarget, type Pulse, type Section, type Tone } from "../lib/resources";
import { forgetRequestedScreen, haptic, requestedScreen, setBackButton, telegramPhoto } from "../lib/telegram";
import { AppContext, type AppContextValue, type Screen, type Tab, type ToastAction } from "./app-context";
import { Icon, type IconName } from "./icons";
import { AccountPage, NotificationsPage } from "./screens/account";
import { CustomerHome, StaffHome } from "./screens/home";
import { OrderNewPage, OrderPage, OrdersTab } from "./screens/orders";
import {
  CustomerPage,
  DestinationPage,
  MoreTab,
  ProxyPage,
  SectionPage,
  ServicePage,
  SessionNewPage,
} from "./screens/staff";
import { TicketNewPage, TicketPage, TicketsTab } from "./screens/support";
import { PaymentPage, PaymentsTab, TopupPage, WalletTab } from "./screens/wallet";
import { Avatar, Badge, IconButton } from "./ui";

interface TabSpec {
  readonly key: Tab;
  readonly label: string;
  readonly icon: IconName;
  /** Pulse badge shown on the tab. */
  readonly badge?: string;
}

const customerTabs: readonly TabSpec[] = [
  { key: "home", label: "خانه", icon: "home" },
  { key: "orders", label: "سفارش‌ها", icon: "orders" },
  { key: "wallet", label: "کیف پول", icon: "wallet" },
  { key: "tickets", label: "پشتیبانی", icon: "chat", badge: "tickets" },
];

const staffTabs: readonly TabSpec[] = [
  { key: "home", label: "میز کار", icon: "home" },
  { key: "orders", label: "سفارش‌ها", icon: "orders", badge: "orders" },
  { key: "payments", label: "رسیدها", icon: "receipt", badge: "payments" },
  { key: "tickets", label: "تیکت‌ها", icon: "chat", badge: "tickets" },
  { key: "more", label: "بیشتر", icon: "grid" },
];

interface StackEntry {
  readonly id: number;
  readonly screen: Screen;
}

interface ToastEntry {
  readonly id: number;
  readonly message: string;
  readonly tone: Tone;
  readonly action?: ToastAction;
}

let sequence = 0;

export function App({ identity, onSignOut }: { readonly identity: Identity; readonly onSignOut: () => void }) {
  const staff = identity.shell === "staff";
  const tabs = staff ? staffTabs : customerTabs;
  const [tab, setTabState] = useState<Tab>("home");
  const [stack, setStack] = useState<readonly StackEntry[]>([]);
  const [toasts, setToasts] = useState<readonly ToastEntry[]>([]);
  const [pulse, setPulse] = useState<Pulse | null>(null);
  const [online, setOnline] = useState(true);
  const mainRef = useRef<HTMLElement>(null);
  const lastPulse = useRef<string | null>(null);
  const lastNotice = useRef<string | null>(null);
  const topScreen = useRef<Screen | null>(null);

  const push = useCallback((screen: Screen) => {
    sequence += 1;
    const id = sequence;
    setStack((previous) => [...previous, { id, screen }]);
  }, []);

  const pop = useCallback(() => {
    setStack((previous) => previous.slice(0, -1));
  }, []);

  const replace = useCallback((screen: Screen) => {
    sequence += 1;
    const id = sequence;
    setStack((previous) => [...previous.slice(0, -1), { id, screen }]);
  }, []);

  const setTab = useCallback(
    (next: Tab) => {
      setStack([]);
      if (next === tab) {
        mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      haptic.select();
      setTabState(next);
      mainRef.current?.scrollTo({ top: 0 });
    },
    [tab],
  );

  const toast = useCallback((message: string, tone: Tone = "info", action?: ToastAction) => {
    sequence += 1;
    const id = sequence;
    setToasts((previous) => [...previous.slice(-2), { id, message, tone, ...(action === undefined ? {} : { action }) }]);
    setTimeout(
      () => {
        setToasts((previous) => previous.filter((entry) => entry.id !== id));
      },
      action === undefined ? 3200 : 6000,
    );
  }, []);

  const openTarget = useCallback(
    (target: NoticeTarget) => {
      if (target.kind === "customer" && !staff) {
        return;
      }
      push({ kind: target.kind, id: target.id });
    },
    [push, staff],
  );

  const openSection = useCallback(
    (section: Section) => {
      const asTab = tabs.find((entry) => entry.key === section);
      if (asTab !== undefined) {
        setTab(asTab.key);
        return;
      }
      if (section === "account") {
        push({ kind: "account" });
        return;
      }
      push({ kind: "section", section });
    },
    [push, setTab, tabs],
  );

  // Telegram's back button closes the top page.
  useEffect(() => {
    setBackButton(stack.length > 0 ? pop : null);
  }, [pop, stack.length]);

  useEffect(() => {
    topScreen.current = stack[stack.length - 1]?.screen ?? null;
  }, [stack]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && stack.length > 0 && document.querySelector(".sheet") === null) {
        pop();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [pop, stack.length]);

  // A notification button or startapp link opens its screen once signed in.
  useEffect(() => {
    const target = parseTarget(requestedScreen());
    forgetRequestedScreen();
    if (target !== null) {
      openTarget(target);
    }
  }, [openTarget]);

  useEffect(
    () =>
      followPulse((next) => {
        const serialized = JSON.stringify(next);
        if (lastPulse.current !== null && lastPulse.current !== serialized) {
          refreshAll();
        }
        lastPulse.current = serialized;
        setPulse(next);
        const latest = next.latest;
        if (latest !== null && !latest.read && lastNotice.current !== null && lastNotice.current !== latest.id) {
          const target = latest.target;
          const top = topScreen.current;
          // The open page already refreshed itself above; a toast pointing at it would be noise.
          const alreadyOpen =
            target !== null && top !== null && "id" in top && top.kind === target.kind && top.id === target.id;
          if (alreadyOpen) {
            haptic.select();
          } else {
            haptic.warning();
            toast(latest.title, "info", target === null ? undefined : { label: "مشاهده", run: () => openTarget(target) });
          }
        }
        lastNotice.current = latest?.id ?? "";
      }),
    [openTarget, toast],
  );

  useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) {
        refreshAll();
      }
    };
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const value: AppContextValue = useMemo(
    () => ({
      identity,
      staff,
      tab,
      pulse,
      setTab,
      push,
      pop,
      replace,
      toast,
      openTarget,
      openSection,
      signOut: onSignOut,
    }),
    [identity, staff, tab, pulse, setTab, push, pop, replace, toast, openTarget, openSection, onSignOut],
  );

  const current = tabs.find((entry) => entry.key === tab) ?? tabs[0];
  const badges = pulse?.badges ?? {};
  const covered = stack.length > 0;

  return (
    <AppContext.Provider value={value}>
      <div className="app">
        <header className="app-header" inert={covered}>
          <button type="button" className="header-profile" onClick={() => push({ kind: "account" })} aria-label="حساب من">
            <Avatar name={identity.displayName} photo={telegramPhoto()} size={36} />
          </button>
          <div className="header-title">
            <h1>{tab === "home" ? (staff ? "میز کار" : identity.tenantName) : current?.label}</h1>
            {tab === "home" && staff ? <p>{dayLabel()}</p> : null}
          </div>
          <HeaderAction tab={tab} staff={staff} onPush={push} />
          <IconButton icon="bell" label="اعلان‌ها" badge={pulse?.unread ?? 0} onClick={() => push({ kind: "notifications" })} />
        </header>
        {online ? null : (
          <div className="offline" role="status">
            <Icon name="alert" size={16} /> اتصال اینترنت قطع است؛ تغییرات پس از اتصال دوباره نمایش داده می‌شوند.
          </div>
        )}
        <main className="app-main" ref={mainRef} inert={covered}>
          <TabView tab={tab} staff={staff} />
        </main>
        <nav className="tabbar" aria-label="بخش‌ها" inert={covered}>
          {tabs.map((entry) => {
            const count = entry.badge === undefined ? 0 : (badges[entry.badge] ?? 0);
            return (
              <button
                type="button"
                key={entry.key}
                className="tab"
                aria-current={entry.key === tab ? "page" : undefined}
                onClick={() => setTab(entry.key)}
              >
                <span className="tab-icon">
                  <Icon name={entry.icon} size={24} />
                  {count > 0 ? <Badge count={count} /> : null}
                </span>
                <span>{entry.label}</span>
              </button>
            );
          })}
        </nav>
        {stack.map((entry, index) => (
          <div
            key={entry.id}
            className="screen"
            style={{ zIndex: 20 + index }}
            inert={index < stack.length - 1}
          >
            <ScreenView screen={entry.screen} />
          </div>
        ))}
        <div className="toasts" aria-live="polite">
          {toasts.map((entry) => (
            <div key={entry.id} className="toast" data-tone={entry.tone} role={entry.tone === "negative" ? "alert" : "status"}>
              <Icon
                name={entry.tone === "positive" ? "check" : entry.tone === "negative" ? "alert" : "bell"}
                size={20}
                className="toast-icon"
              />
              <span className="toast-text">{entry.message}</span>
              {entry.action === undefined ? null : (
                <button
                  type="button"
                  onClick={() => {
                    entry.action?.run();
                    setToasts((previous) => previous.filter((item) => item.id !== entry.id));
                  }}
                >
                  {entry.action.label}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </AppContext.Provider>
  );
}

function HeaderAction({ tab, staff, onPush }: { readonly tab: Tab; readonly staff: boolean; readonly onPush: (screen: Screen) => void }) {
  if (staff) {
    return null;
  }
  if (tab === "orders") {
    return <IconButton icon="plus" label="سفارش تازه" onClick={() => onPush({ kind: "orderNew" })} />;
  }
  if (tab === "tickets") {
    return <IconButton icon="plus" label="گفتگوی تازه" onClick={() => onPush({ kind: "ticketNew" })} />;
  }
  if (tab === "wallet") {
    return <IconButton icon="plus" label="شارژ کیف پول" onClick={() => onPush({ kind: "topup" })} />;
  }
  return null;
}

function TabView({ tab, staff }: { readonly tab: Tab; readonly staff: boolean }) {
  if (tab === "home") return staff ? <StaffHome /> : <CustomerHome />;
  if (tab === "orders") return <OrdersTab />;
  if (tab === "wallet") return <WalletTab />;
  if (tab === "payments") return <PaymentsTab />;
  if (tab === "tickets") return <TicketsTab />;
  return <MoreTab />;
}

function ScreenView({ screen }: { readonly screen: Screen }) {
  switch (screen.kind) {
    case "order":
      return <OrderPage id={screen.id} />;
    case "orderNew":
      return <OrderNewPage />;
    case "payment":
      return <PaymentPage id={screen.id} />;
    case "topup":
      return <TopupPage amount={screen.amount} />;
    case "ticket":
      return <TicketPage id={screen.id} />;
    case "ticketNew":
      return <TicketNewPage />;
    case "customer":
      return <CustomerPage id={screen.id} />;
    case "section":
      return <SectionPage section={screen.section} />;
    case "service":
      return <ServicePage id={screen.id} />;
    case "sessionNew":
      return <SessionNewPage />;
    case "proxy":
      return <ProxyPage />;
    case "destination":
      return <DestinationPage />;
    case "notifications":
      return <NotificationsPage />;
    case "account":
      return <AccountPage />;
  }
}
