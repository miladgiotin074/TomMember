"use client";

import { useEffect, useRef, useState } from "react";
import { download, get, newIdempotencyKey, post } from "../../lib/api";
import { useResource } from "../../lib/data";
import { dateTime, digits, handle, onlyDigits, relativeTime, toLatinDigits, toman } from "../../lib/format";
import { messageFor } from "../../lib/messages";
import {
  readCustomer,
  readDestination,
  readMutation,
  readProxies,
  readServices,
  type CustomerDetail,
  type Section,
  type ServiceItem,
  type ShellRow,
} from "../../lib/resources";
import { haptic } from "../../lib/telegram";
import { useAction, useApp, useDirty } from "../app-context";
import { Icon, type IconName } from "../icons";
import { RowList, SectionList } from "../rows";
import {
  AmountInput,
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmSheet,
  Details,
  ErrorState,
  ListSkeleton,
  NumberInput,
  Page,
  Pill,
  SectionTitle,
  Segmented,
  Skeleton,
  TextArea,
  TextInput,
  Toggle,
  TonePill,
} from "../ui";
import { Tile } from "./home";

interface MoreItem {
  readonly icon: IconName;
  readonly label: string;
  readonly hint: string;
  readonly run: () => void;
  readonly badge?: number;
}

export function MoreTab() {
  const { push, openSection, toast } = useApp();
  const [exporting, setExporting] = useState(false);
  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await download("/api/v1/reports/orders.csv");
      const name = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
      const file = new File([blob], name, { type: "text/csv" });
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = name;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
      haptic.success();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        toast(messageFor(error), "negative");
      }
    } finally {
      setExporting(false);
    }
  };
  const groups: readonly { readonly title: string; readonly items: readonly MoreItem[] }[] = [
    {
      title: "مدیریت",
      items: [
        { icon: "users", label: "مشتری‌ها", hint: "موجودی، سفارش‌ها و مسدودسازی", run: () => openSection("customers") },
        { icon: "box", label: "خدمات", hint: "قیمت، بازهٔ تعداد و فعال بودن", run: () => openSection("services") },
        { icon: "card", label: "کارت مقصد", hint: "کارت یا حسابی که مشتری‌ها به آن واریز می‌کنند", run: () => push({ kind: "destination" }) },
      ],
    },
    {
      title: "اجرا",
      items: [
        { icon: "key", label: "نشست‌ها", hint: "نشست‌های تلگرام و سلامت‌شان", run: () => openSection("sessions") },
        { icon: "server", label: "پروکسی", hint: "پروکسی فعال برای اتصال نشست‌ها", run: () => push({ kind: "proxy" }) },
      ],
    },
    {
      title: "گزارش",
      items: [
        { icon: "activity", label: "رویدادها", hint: "کارهای حساس و ورودها", run: () => openSection("audit") },
        {
          icon: "download",
          label: exporting ? "در حال ساخت خروجی…" : "خروجی سفارش‌ها",
          hint: "فایل CSV برای اکسل",
          run: () => void exportCsv(),
        },
      ],
    },
    {
      title: "حساب",
      items: [{ icon: "user", label: "حساب من", hint: "اطلاعات ورود و خروج", run: () => push({ kind: "account" }) }],
    },
  ];
  return (
    <div className="stack">
      {groups.map((group) => (
        <div key={group.title}>
          <h3 className="group-title">{group.title}</h3>
          <div className="list">
            {group.items.map((item) => (
              <button
                type="button"
                key={item.label}
                className="row row-button"
                onClick={() => {
                  haptic.tap();
                  item.run();
                }}
              >
                <span className="row-icon" data-tone="info">
                  <Icon name={item.icon} size={20} />
                </span>
                <span className="row-main">
                  <span className="row-title">{item.label}</span>
                  <span className="row-sub">{item.hint}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 ? <Badge count={item.badge} /> : null}
                <Icon name="chevron" size={18} className="row-chevron" />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** A section opened from a tile or the more menu, as its own page. */
export function SectionPage({ section }: { readonly section: Section }) {
  const { push, staff } = useApp();
  const [filter, setFilter] = useState<string | null>(null);
  const titles: Readonly<Partial<Record<Section, string>>> = {
    customers: "مشتری‌ها",
    services: "خدمات",
    sessions: "نشست‌ها",
    audit: "رویدادها",
    payments: "رسیدها",
    orders: "سفارش‌ها",
    tickets: "پشتیبانی",
    wallet: "کیف پول",
  };
  const actions =
    staff && section === "services" ? (
      <Button size="sm" block={false} icon="plus" onClick={() => push({ kind: "service", id: null })}>
        خدمت تازه
      </Button>
    ) : staff && section === "sessions" ? (
      <Button size="sm" block={false} icon="plus" onClick={() => push({ kind: "sessionNew" })}>
        نشست
      </Button>
    ) : undefined;
  return (
    <Page title={titles[section] ?? "فهرست"} actions={actions}>
      {section === "sessions" ? (
        <SessionsList />
      ) : (
        <SectionList section={section} filter={filter} onFilter={setFilter} />
      )}
    </Page>
  );
}

function SessionsList() {
  const action = useAction();
  const [target, setTarget] = useState<ShellRow | null>(null);
  return (
    <>
      <SectionList
        section="sessions"
        filter={null}
        onFilter={() => undefined}
        header={(lines) => (
          <div className="tiles">
            {lines.map((line) => (
              <Tile key={line.key} label={line.label} value={line.value} tone={line.tone} />
            ))}
          </div>
        )}
        onOpen={(row) => () => setTarget(row)}
      />
      <ConfirmSheet
        open={target !== null}
        onClose={() => setTarget(null)}
        title="حذف نشست"
        text={`نشست «${target?.title ?? ""}» از چرخهٔ کار خارج می‌شود. این کار برگشت ندارد.`}
        confirm="حذف نشست"
        tone="danger"
        busy={action.busy}
        onConfirm={() => {
          if (target === null) {
            return;
          }
          void action.run(() => post(`/api/v1/sessions/${target.id}/delete`, {}, readMutation), {
            success: "نشست حذف شد",
            then: () => setTarget(null),
          });
        }}
      />
    </>
  );
}

export function CustomerPage({ id }: { readonly id: string }) {
  const customer = useResource(`customer:${id}`, (signal) => get(`/api/v1/customers/${id}`, readCustomer, { signal }));
  const [sheet, setSheet] = useState<"adjust" | "status" | null>(null);
  const data = customer.data;
  if (data === null) {
    return (
      <Page title="مشتری">
        {customer.error === null ? (
          <div className="stack">
            <Skeleton height={120} radius={20} />
            <ListSkeleton rows={3} />
          </div>
        ) : (
          <ErrorState error={customer.error} onRetry={customer.reload} />
        )}
      </Page>
    );
  }
  const blocked = data.status.code === "blocked";
  return (
    <Page
      title={data.name}
      subtitle={data.username === null ? `شناسهٔ تلگرام ${digits(data.telegramId)}` : handle(data.username)}
      footer={
        <div className="button-row">
          <Button variant={blocked ? "secondary" : "danger"} icon={blocked ? "check" : "ban"} onClick={() => setSheet("status")}>
            {blocked ? "رفع مسدودی" : "مسدود کردن"}
          </Button>
          <Button icon="wallet" onClick={() => setSheet("adjust")}>
            تغییر موجودی
          </Button>
        </div>
      }
    >
      <div className="stack">
        <Card className="profile-card">
          <Avatar name={data.name} size={56} />
          <div className="profile-main">
            <strong>{data.name}</strong>
            <span className="muted small">عضو از {dateTime(data.joinedAt)}</span>
            <span className="muted small">
              آخرین ورود: {data.lastSeenAt === null ? "—" : relativeTime(data.lastSeenAt)}
            </span>
          </div>
          <Pill status={data.status} />
        </Card>
        <div className="tiles">
          <Tile label="موجودی" value={toman(data.wallet.available)} icon="wallet" tone="positive" />
          <Tile label="رزرو" value={toman(data.wallet.reserved)} icon="lock" />
          <Tile label="سفارش باز" value={digits(data.counts.activeOrders)} icon="orders" tone={data.counts.activeOrders > 0 ? "info" : null} />
          <Tile
            label="رسید در انتظار"
            value={digits(data.counts.pendingPayments)}
            icon="receipt"
            tone={data.counts.pendingPayments > 0 ? "warning" : null}
          />
        </div>
        <SectionTitle>
          سفارش‌های اخیر <span className="muted">({digits(data.counts.orders)})</span>
        </SectionTitle>
        {data.recentOrders.length === 0 ? (
          <p className="muted center small">هنوز سفارشی ثبت نکرده است.</p>
        ) : (
          <RowList rows={data.recentOrders} />
        )}
      </div>
      <AdjustSheet customer={data} open={sheet === "adjust"} onClose={() => setSheet(null)} />
      <StatusSheet customer={data} open={sheet === "status"} onClose={() => setSheet(null)} />
    </Page>
  );
}

function AdjustSheet({ customer, open, onClose }: { readonly customer: CustomerDetail; readonly open: boolean; readonly onClose: () => void }) {
  const action = useAction();
  const [direction, setDirection] = useState<"credit" | "debit">("credit");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const keyRef = useRef(newIdempotencyKey());
  useEffect(() => {
    keyRef.current = newIdempotencyKey();
  }, [direction, amount, reason]);
  const exceeds = direction === "debit" && amount.length > 0 && BigInt(amount) > BigInt(customer.wallet.available);
  const valid = amount.length > 0 && BigInt(amount) > 0n && reason.trim().length >= 2 && !exceeds;
  return (
    <ConfirmSheet
      open={open}
      onClose={onClose}
      title="تغییر موجودی"
      text={`موجودی فعلی: ${toman(customer.wallet.available)}. این تغییر در دفتر کل ثبت و به مشتری خبر داده می‌شود.`}
      confirm={direction === "credit" ? "افزایش موجودی" : "کاهش موجودی"}
      tone={direction === "credit" ? "primary" : "danger"}
      busy={action.busy}
      onConfirm={() => {
        if (!valid) {
          return;
        }
        void action.run(
          () =>
            post(`/api/v1/customers/${customer.id}/adjust`, { direction, amount, reason: reason.trim() }, readMutation, {
              idempotencyKey: keyRef.current,
            }),
          {
            success: "موجودی به‌روز شد",
            then: () => {
              setAmount("");
              setReason("");
              onClose();
            },
          },
        );
      }}
    >
      <Segmented
        label="نوع تغییر"
        value={direction}
        onChange={setDirection}
        options={[
          { key: "credit", label: "افزایش" },
          { key: "debit", label: "کاهش" },
        ]}
      />
      <AmountInput
        label="مبلغ"
        value={amount}
        onChange={setAmount}
        error={exceeds ? "بیشتر از موجودی قابل استفاده است" : null}
      />
      <TextArea
        label="دلیل"
        rows={2}
        maxLength={300}
        placeholder="مثلاً جبران سفارش ناموفق"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
    </ConfirmSheet>
  );
}

function StatusSheet({ customer, open, onClose }: { readonly customer: CustomerDetail; readonly open: boolean; readonly onClose: () => void }) {
  const action = useAction();
  const [reason, setReason] = useState("");
  const blocked = customer.status.code === "blocked";
  const next = blocked ? "active" : "blocked";
  return (
    <ConfirmSheet
      open={open}
      onClose={onClose}
      title={blocked ? "رفع مسدودی" : "مسدود کردن مشتری"}
      text={
        blocked
          ? "مشتری دوباره می‌تواند وارد شود، سفارش بدهد و کیف پول را شارژ کند."
          : "مشتری فوراً از حساب خارج می‌شود و تا رفع مسدودی نمی‌تواند وارد شود. موجودی و سفارش‌ها دست نمی‌خورند."
      }
      confirm={blocked ? "رفع مسدودی" : "مسدود کردن"}
      tone={blocked ? "primary" : "danger"}
      busy={action.busy}
      onConfirm={() =>
        void action.run(
          () =>
            post(
              `/api/v1/customers/${customer.id}/status`,
              { status: next, ...(reason.trim().length === 0 ? {} : { reason: reason.trim() }) },
              readMutation,
            ),
          { success: blocked ? "مسدودی برداشته شد" : "مشتری مسدود شد", then: onClose },
        )
      }
    >
      <TextArea label="دلیل (اختیاری)" rows={2} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} />
    </ConfirmSheet>
  );
}

export function ServicePage({ id }: { readonly id: string | null }) {
  const services = useResource("services", (signal) => get("/api/v1/services", readServices, { signal }));
  if (services.data === null) {
    return (
      <Page title={id === null ? "خدمت تازه" : "ویرایش خدمت"}>
        {services.error === null ? <ListSkeleton rows={3} /> : <ErrorState error={services.error} onRetry={services.reload} />}
      </Page>
    );
  }
  const service = id === null ? null : (services.data.find((item) => item.id === id) ?? null);
  if (id !== null && service === null) {
    return (
      <Page title="ویرایش خدمت">
        <ErrorState error={new Error("service_not_found")} onRetry={services.reload} />
      </Page>
    );
  }
  return <ServiceForm key={service?.id ?? "new"} service={service} />;
}

function ServiceForm({ service }: { readonly service: ServiceItem | null }) {
  const { pop } = useApp();
  const action = useAction();
  const [code, setCode] = useState(service?.code ?? "");
  const [name, setName] = useState(service?.name ?? "");
  const [description, setDescription] = useState(service?.description ?? "");
  const [price, setPrice] = useState(service?.unitPrice ?? "");
  const [min, setMin] = useState(String(service?.minQuantity ?? 1));
  const [max, setMax] = useState(String(service?.maxQuantity ?? 2000));
  const [active, setActive] = useState(service?.active ?? true);
  const dirty =
    service === null
      ? code.length > 0 || name.length > 0
      : name !== service.name ||
        description !== (service.description ?? "") ||
        price !== service.unitPrice ||
        min !== String(service.minQuantity) ||
        max !== String(service.maxQuantity) ||
        active !== service.active;
  useDirty(dirty);
  const codeOk = /^[a-z0-9-]{2,64}$/.test(code.trim().toLowerCase());
  const bounds = Number(min) >= 1 && Number(max) >= Number(min) && Number(max) <= 2000;
  const valid = (service !== null || codeOk) && name.trim().length > 0 && price.length > 0 && BigInt(price) > 0n && bounds;

  const save = () => {
    if (!valid) {
      return;
    }
    const body =
      service === null
        ? {
            code: code.trim().toLowerCase(),
            name: name.trim(),
            description: description.trim(),
            unitPrice: price,
            minQuantity: Number(min),
            maxQuantity: Number(max),
          }
        : {
            name: name.trim(),
            description: description.trim().length === 0 ? null : description.trim(),
            unitPrice: price,
            minQuantity: Number(min),
            maxQuantity: Number(max),
            active,
          };
    void action.run(() => post(service === null ? "/api/v1/services" : `/api/v1/services/${service.id}`, body, readMutation), {
      success: service === null ? "خدمت ساخته شد" : "تغییرات ذخیره شد",
      then: pop,
    });
  };

  return (
    <Page
      title={service === null ? "خدمت تازه" : "ویرایش خدمت"}
      subtitle={service?.code}
      footer={
        <Button busy={action.busy} disabled={!valid || !dirty} onClick={save}>
          {service === null ? "ساخت خدمت" : "ذخیرهٔ تغییرات"}
        </Button>
      }
    >
      <div className="stack">
        {service === null ? (
          <TextInput
            label="کد خدمت"
            ltr
            maxLength={64}
            placeholder="member-add"
            value={code}
            onChange={(event) => setCode(toLatinDigits(event.target.value).toLowerCase())}
            hint="حروف انگلیسی کوچک، عدد و خط تیره. بعداً تغییر نمی‌کند."
            error={code.length > 0 && !codeOk ? "کد معتبر نیست" : null}
          />
        ) : null}
        <TextInput label="نام" maxLength={160} value={name} onChange={(event) => setName(event.target.value)} />
        <TextArea
          label="توضیح (اختیاری)"
          rows={2}
          maxLength={500}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          hint="زیر نام خدمت به مشتری نشان داده می‌شود."
        />
        <AmountInput label="قیمت هر شماره" value={price} onChange={setPrice} />
        <div className="grid-2">
          <NumberInput label="حداقل تعداد" value={min} onChange={setMin} max={2000} />
          <NumberInput
            label="حداکثر تعداد"
            value={max}
            onChange={setMax}
            max={2000}
            error={min.length > 0 && max.length > 0 && Number(max) < Number(min) ? "کمتر از حداقل است" : null}
          />
        </div>
        {service === null ? null : (
          <Card>
            <Toggle
              label="فعال برای مشتری‌ها"
              hint="خدمت غیرفعال در فهرست سفارش دیده نمی‌شود؛ سفارش‌های قبلی دست نمی‌خورند."
              checked={active}
              onChange={setActive}
            />
          </Card>
        )}
      </div>
    </Page>
  );
}

export function SessionNewPage() {
  const { pop } = useApp();
  const action = useAction();
  const [label, setLabel] = useState("");
  const [session, setSession] = useState("");
  const [phoneMask, setPhoneMask] = useState("");
  useDirty(session.length > 0);
  const valid = label.trim().length > 0 && session.trim().length >= 10;
  return (
    <Page
      title="افزودن نشست"
      footer={
        <Button
          busy={action.busy}
          disabled={!valid}
          icon="lock"
          onClick={() =>
            void action.run(
              () =>
                post(
                  "/api/v1/sessions",
                  {
                    label: label.trim(),
                    session: session.trim(),
                    ...(phoneMask.trim().length === 0 ? {} : { phoneMask: phoneMask.trim() }),
                  },
                  readMutation,
                ),
              {
                success: "نشست اضافه شد و برای بررسی سلامت در صف است",
                then: () => {
                  setSession("");
                  pop();
                },
              },
            )
          }
        >
          ذخیرهٔ رمزنگاری‌شده
        </Button>
      }
    >
      <div className="stack">
        <div className="callout" data-tone="info">
          <Icon name="lock" />
          <span>رشتهٔ نشست پیش از ذخیره رمزنگاری می‌شود و دیگر نمایش داده نمی‌شود.</span>
        </div>
        <TextInput label="برچسب" maxLength={160} placeholder="مثلاً حساب شمارهٔ ۳" value={label} onChange={(event) => setLabel(event.target.value)} />
        <TextInput
          label="شمارهٔ نمایشی (اختیاری)"
          ltr
          maxLength={32}
          placeholder="+98 912 *** **67"
          value={phoneMask}
          onChange={(event) => setPhoneMask(event.target.value)}
        />
        <TextArea
          label="رشتهٔ نشست"
          ltr
          rows={5}
          maxLength={8000}
          autoComplete="off"
          spellCheck={false}
          value={session}
          onChange={(event) => setSession(event.target.value)}
        />
      </div>
    </Page>
  );
}

export function ProxyPage() {
  const action = useAction();
  const proxies = useResource("proxies", (signal) => get("/api/v1/proxies", readProxies, { signal }));
  const [host, setHost] = useState("");
  const [port, setPort] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const valid = host.trim().length > 0 && Number(port) >= 1 && Number(port) <= 65535;
  return (
    <Page
      title="پروکسی"
      footer={
        <Button
          busy={action.busy}
          disabled={!valid}
          onClick={() =>
            void action.run(
              () =>
                post(
                  "/api/v1/proxies",
                  {
                    host: host.trim(),
                    port: Number(port),
                    ...(username.trim().length === 0 ? {} : { username: username.trim() }),
                    ...(password.length === 0 ? {} : { password }),
                  },
                  readMutation,
                ),
              {
                success: "پروکسی تازه فعال شد",
                then: () => {
                  setHost("");
                  setPort("");
                  setUsername("");
                  setPassword("");
                },
              },
            )
          }
        >
          فعال کردن این پروکسی
        </Button>
      }
    >
      <div className="stack">
        {proxies.data === null ? (
          proxies.error === null ? (
            <ListSkeleton rows={1} />
          ) : (
            <ErrorState error={proxies.error} onRetry={proxies.reload} />
          )
        ) : proxies.data.length === 0 ? (
          <div className="callout" data-tone="warning">
            <Icon name="alert" />
            <span>پروکسی‌ای تنظیم نشده است؛ نشست‌ها مستقیم وصل می‌شوند.</span>
          </div>
        ) : (
          <div className="list">
            {proxies.data.map((proxy) => (
              <div className="row" key={proxy.id}>
                <span className="row-icon" data-tone={proxy.active ? "positive" : "neutral"}>
                  <Icon name="server" size={20} />
                </span>
                <span className="row-main">
                  <span className="row-title ltr-inline">
                    {proxy.host}:{proxy.port}
                  </span>
                  <span className="row-sub">
                    {proxy.hasAuth ? "با نام کاربری" : "بدون احراز هویت"}
                    {proxy.lastCheckedAt === null ? "" : ` · بررسی ${relativeTime(proxy.lastCheckedAt)}`}
                  </span>
                </span>
                <span className="row-end">
                  {proxy.active ? <TonePill tone="positive">فعال</TonePill> : null}
                  {proxy.lastOk === false ? <TonePill tone="negative">خطا</TonePill> : null}
                </span>
              </div>
            ))}
          </div>
        )}
        <SectionTitle>پروکسی تازه</SectionTitle>
        <p className="muted small">پروکسی تازه جای پروکسی فعال فعلی را می‌گیرد.</p>
        <div className="grid-2 grid-host">
          <TextInput label="آدرس" ltr maxLength={255} placeholder="proxy.example.com" value={host} onChange={(event) => setHost(event.target.value)} />
          <TextInput
            label="پورت"
            ltr
            inputMode="numeric"
            maxLength={5}
            placeholder="1080"
            value={port}
            onChange={(event) => setPort(onlyDigits(event.target.value, 5))}
          />
        </div>
        <div className="grid-2">
          <TextInput label="نام کاربری" ltr maxLength={160} autoComplete="off" value={username} onChange={(event) => setUsername(event.target.value)} />
          <TextInput
            label="رمز"
            ltr
            type="password"
            maxLength={160}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
      </div>
    </Page>
  );
}

export function DestinationPage() {
  const { pop } = useApp();
  const destination = useResource("settings:payment", (signal) => get("/api/v1/settings/payment", readDestination, { signal }));
  if (destination.data === null) {
    return (
      <Page title="کارت مقصد">
        {destination.error === null ? <ListSkeleton rows={2} /> : <ErrorState error={destination.error} onRetry={destination.reload} />}
      </Page>
    );
  }
  return <DestinationForm key={destination.data.cardNumber ?? "new"} initial={destination.data} onSaved={pop} />;
}

function DestinationForm({
  initial,
  onSaved,
}: {
  readonly initial: { readonly cardNumber: string | null; readonly holder: string | null; readonly bank: string | null; readonly sheba: string | null; readonly note: string | null };
  readonly onSaved: () => void;
}) {
  const action = useAction();
  const [card, setCard] = useState(initial.cardNumber ?? "");
  const [holder, setHolder] = useState(initial.holder ?? "");
  const [bank, setBank] = useState(initial.bank ?? "");
  const [sheba, setSheba] = useState(initial.sheba ?? "");
  const [note, setNote] = useState(initial.note ?? "");
  const cardOk = /^\d{16}$/.test(card);
  const shebaClean = toLatinDigits(sheba).replace(/[\s-]/g, "").toUpperCase();
  const shebaOk = shebaClean.length === 0 || /^IR\d{24}$/.test(shebaClean);
  const valid = cardOk && holder.trim().length >= 2 && shebaOk;
  return (
    <Page
      title="کارت مقصد"
      subtitle="مشتری‌ها برای شارژ به این کارت واریز می‌کنند"
      footer={
        <Button
          busy={action.busy}
          disabled={!valid}
          onClick={() =>
            void action.run(
              () =>
                post(
                  "/api/v1/settings/payment",
                  { cardNumber: card, holder: holder.trim(), bank: bank.trim(), sheba: shebaClean, note: note.trim() },
                  readDestination,
                ),
              { success: "کارت مقصد ذخیره شد", then: onSaved },
            )
          }
        >
          ذخیره
        </Button>
      }
    >
      <div className="stack">
        <TextInput
          label="شمارهٔ کارت"
          ltr
          inputMode="numeric"
          placeholder="6037 9911 2233 4455"
          value={card.replace(/(\d{4})(?=\d)/g, "$1 ")}
          onChange={(event) => setCard(onlyDigits(event.target.value, 16))}
          error={card.length > 0 && !cardOk ? "شمارهٔ کارت ۱۶ رقم است" : null}
        />
        <TextInput label="نام صاحب کارت" maxLength={120} value={holder} onChange={(event) => setHolder(event.target.value)} />
        <TextInput label="نام بانک (اختیاری)" maxLength={60} value={bank} onChange={(event) => setBank(event.target.value)} />
        <TextInput
          label="شمارهٔ شبا (اختیاری)"
          ltr
          maxLength={34}
          placeholder="IR000000000000000000000000"
          value={sheba}
          onChange={(event) => setSheba(event.target.value.toUpperCase())}
          error={!shebaOk ? "شبا با IR و ۲۴ رقم نوشته می‌شود" : null}
        />
        <TextArea
          label="یادداشت برای مشتری (اختیاری)"
          rows={2}
          maxLength={300}
          placeholder="مثلاً واریز فقط از کارت به نام خودتان"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
    </Page>
  );
}
