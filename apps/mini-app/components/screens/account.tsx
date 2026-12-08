"use client";

import { useEffect, useState } from "react";
import { get, post } from "../../lib/api";
import { refreshAll, useResource } from "../../lib/data";
import { handle, relativeTime } from "../../lib/format";
import { readNotifications, readUnread, type NotificationItem } from "../../lib/resources";
import { haptic, telegramPhoto } from "../../lib/telegram";
import { useApp } from "../app-context";
import { Icon, type IconName } from "../icons";
import { Avatar, Button, Card, ConfirmSheet, Details, EmptyState, ErrorState, ListSkeleton, Page } from "../ui";

export function AccountPage() {
  const { identity, staff, signOut } = useApp();
  const [leaving, setLeaving] = useState(false);
  return (
    <Page title="حساب من">
      <div className="stack">
        <Card className="profile-card profile-card-large">
          <Avatar name={identity.displayName} photo={telegramPhoto()} size={64} />
          <div className="profile-main">
            <strong>{identity.displayName}</strong>
            <span className="muted">{identity.username === null ? "بدون نام کاربری" : handle(identity.username)}</span>
          </div>
        </Card>
        <Card>
          <Details
            items={[
              ["نوع حساب", staff ? "کارکنان" : "مشتری"],
              ["مجموعه", identity.tenantName],
              ["ورود با", "تلگرام"],
            ]}
          />
        </Card>
        <Card className="note-card">
          <Icon name="info" />
          <p>
            اعلان‌های سفارش، رسید و پشتیبانی هم داخل همین برنامه و هم در گفتگو با ربات فرستاده می‌شوند. اگر ربات را متوقف کرده‌اید،
            برای دریافت اعلان‌ها دوباره آن را شروع کنید.
          </p>
        </Card>
        <Button variant="danger" icon="logout" onClick={() => setLeaving(true)}>
          خروج از حساب
        </Button>
      </div>
      <ConfirmSheet
        open={leaving}
        onClose={() => setLeaving(false)}
        title="خروج از حساب"
        text="نشست این دستگاه بسته می‌شود. با باز کردن دوبارهٔ برنامه از ربات، دوباره وارد می‌شوید."
        confirm="خروج"
        tone="danger"
        busy={false}
        onConfirm={signOut}
      />
    </Page>
  );
}

const typeIcon: Readonly<Record<string, IconName>> = {
  order: "orders",
  payment: "receipt",
  ticket: "chat",
  customer: "user",
};

function iconFor(item: NotificationItem): IconName {
  const prefix = item.target?.kind ?? item.type.split(".")[0] ?? "";
  return typeIcon[prefix] ?? "bell";
}

export function NotificationsPage() {
  const { openTarget } = useApp();
  const list = useResource("notifications", (signal) => get("/api/v1/notifications", readNotifications, { signal }));
  const unread = list.data?.unread ?? 0;

  // Mark everything read once the list has been seen, keeping the dots for this visit.
  useEffect(() => {
    if (unread === 0) {
      return;
    }
    const timer = setTimeout(() => {
      void post("/api/v1/notifications/read", {}, readUnread).then(refreshAll, () => undefined);
    }, 1200);
    return () => {
      clearTimeout(timer);
    };
  }, [unread]);

  return (
    <Page title="اعلان‌ها">
      {list.data === null ? (
        list.error === null ? (
          <ListSkeleton rows={6} />
        ) : (
          <ErrorState error={list.error} onRetry={list.reload} />
        )
      ) : list.data.items.length === 0 ? (
        <EmptyState icon="bell" title="اعلانی نیست" text="تغییر وضعیت سفارش‌ها، رسیدها و پاسخ پشتیبانی اینجا نشان داده می‌شود." />
      ) : (
        <div className="list">
          {list.data.items.map((item) => {
            const target = item.target;
            const content = (
              <>
                <span className="row-icon" data-tone={item.read ? "neutral" : "info"}>
                  <Icon name={iconFor(item)} size={20} />
                </span>
                <span className="row-main">
                  <span className="row-title">{item.title}</span>
                  <span className="row-sub row-sub-wrap">{item.body}</span>
                </span>
                <span className="row-end">
                  <span className="row-time">{relativeTime(item.time)}</span>
                  {item.read ? null : <span className="dot" aria-label="خوانده نشده" />}
                </span>
              </>
            );
            return target === null ? (
              <div className="row" key={item.id}>
                {content}
              </div>
            ) : (
              <button
                type="button"
                className="row row-button"
                key={item.id}
                onClick={() => {
                  haptic.tap();
                  openTarget(target);
                }}
              >
                {content}
              </button>
            );
          })}
        </div>
      )}
    </Page>
  );
}
