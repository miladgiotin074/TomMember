"use client";

import { theme } from "@tommember/ui";
import { useEffect, useState } from "react";
import { authorizedGet, authorizedPost, messageForAuthCode } from "../lib/auth-api";
import type { ShellRow, ShellView } from "../lib/shell-view";

export function SectionActions({
  shell,
  view,
  onDone,
}: {
  readonly shell: "customer" | "staff";
  readonly view: ShellView;
  readonly onDone: () => void;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function run(work: () => Promise<unknown>, clear?: () => void): Promise<void> {
    setPending(true);
    setMessage(null);
    try {
      await work();
      clear?.();
      setMessage("ثبت شد.");
      onDone();
    } catch (error) {
      const code = error instanceof Error ? error.message : "network";
      setMessage(messageForAuthCode(code));
    } finally {
      setPending(false);
    }
  }

  const title = actionTitle(shell, view.section);
  const waitingReceipts =
    shell === "staff" &&
    view.section === "payments" &&
    view.rows.some((row) => row.detail.startsWith("در انتظار"));
  if (shell === "staff" && view.section === "tickets" && view.rows.length === 0) {
    return null;
  }
  if (title === null && !waitingReceipts) {
    return null;
  }
  const heading = title ?? "رسیدهای در انتظار";
  return (
    <section style={panel}>
      <h2 style={panelTitle}>{heading}</h2>
      {shell === "customer" && view.section === "orders" ? <OrderForm disabled={pending} onSubmit={run} /> : null}
      {shell === "customer" && view.section === "payments" ? <PaymentForm disabled={pending} onSubmit={run} /> : null}
      {shell === "customer" && view.section === "tickets" ? <TicketForm disabled={pending} onSubmit={run} /> : null}
      {shell === "staff" && view.section === "sessions" ? <SessionForm disabled={pending} onSubmit={run} /> : null}
      {shell === "staff" && view.section === "orders" ? <ServiceForm disabled={pending} onSubmit={run} /> : null}
      {shell === "staff" && view.section === "orders" ? <SettleForm disabled={pending} onSubmit={run} /> : null}
      {view.section === "tickets" && view.rows.length > 0 ? (
        <ReplyForm rows={view.rows} disabled={pending} onSubmit={run} />
      ) : null}
      {shell === "staff" && view.section === "payments"
        ? view.rows
            .filter((row) => row.detail.startsWith("در انتظار"))
            .map((row) => (
            <button
              key={row.id}
              type="button"
              disabled={pending}
              onClick={() => void run(() => authorizedPost(`/api/v1/payments/${row.id}/approve`, {}))}
              style={button}
            >
              تأیید {row.title}
            </button>
          ))
        : null}
      {message === null ? null : <p style={{ color: theme.muted, lineHeight: 1.7 }}>{message}</p>}
    </section>
  );
}

function actionTitle(shell: "customer" | "staff", section: ShellView["section"]): string | null {
  if (shell === "customer" && section === "orders") return "سفارش تازه";
  if (shell === "customer" && section === "payments") return "شارژ با رسید";
  if (shell === "customer" && section === "tickets") return "تیکت تازه";
  if (shell === "staff" && section === "orders") return "خدمت و تسویه";
  if (shell === "staff" && section === "sessions") return "نشست و پروکسی";
  if (section === "tickets") return "پاسخ و پیگیری";
  return null;
}

function OrderForm({
  disabled,
  onSubmit,
}: {
  readonly disabled: boolean;
  readonly onSubmit: (work: () => Promise<unknown>, clear?: () => void) => Promise<void>;
}) {
  const [serviceId, setServiceId] = useState("");
  const [lines, setLines] = useState("");
  const [services, setServices] = useState<readonly ServiceChoice[]>([]);
  useEffect(() => {
    let cancelled = false;
    void authorizedGet("/api/v1/services")
      .then((body) => {
        if (!cancelled) {
          setServices(readServices(body));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const submitted = lines.split(/\r?\n/).filter((line) => line.trim().length > 0);
        void onSubmit(
          () =>
            authorizedPost(
              "/api/v1/orders",
              { serviceId, lines: submitted },
              { "Idempotency-Key": randomKey() },
            ),
          () => setLines(""),
        );
      }}
    >
      <p style={formHeading}>شماره‌ها را هر کدام در یک خط بنویسید.</p>
      <label style={{ display: "block", marginTop: 12 }}>
        <span style={{ color: theme.muted }}>سرویس</span>
        <select value={serviceId} onChange={(event) => setServiceId(event.currentTarget.value)} style={input}>
          <option value="">{services.length === 0 ? "سرویسی ثبت نشده است" : "انتخاب سرویس"}</option>
          {services.map((service) => (
            <option key={service.id} value={service.id}>
              {service.name} · {service.unitPrice}
            </option>
          ))}
        </select>
      </label>
      <Area label="شماره‌ها" value={lines} onChange={setLines} />
      <button type="submit" disabled={disabled || serviceId.length === 0} style={button}>
        ثبت سفارش
      </button>
    </form>
  );
}

function PaymentForm({
  disabled,
  onSubmit,
}: {
  readonly disabled: boolean;
  readonly onSubmit: (work: () => Promise<unknown>, clear?: () => void) => Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const receipt = file;
        if (receipt === null) {
          return;
        }
        void onSubmit(async () => {
          const encoded = await readReceipt(receipt);
          await authorizedPost(
            "/api/v1/payments",
            { amount, note, mime: encoded.mime, receiptBase64: encoded.receiptBase64 },
            { "Idempotency-Key": randomKey() },
          );
        }, () => {
          setNote("");
          setFile(null);
        });
      }}
    >
      <p style={formHeading}>مبلغ به تومان است و رسید فقط برای بررسی نگه داشته می‌شود.</p>
      <Field label="مبلغ تومان" value={amount} onChange={setAmount} />
      <Field label="یادداشت" value={note} onChange={setNote} />
      <label style={{ display: "block", marginTop: 12 }}>
        <span style={{ color: theme.muted }}>رسید</span>
        <input
          type="file"
          accept="image/*,application/pdf"
          onChange={(event) => {
            const next = event.currentTarget.files?.[0] ?? null;
            setFile(next);
          }}
          style={input}
        />
      </label>
      <button type="submit" disabled={disabled} style={button}>
        ارسال رسید
      </button>
    </form>
  );
}

function TicketForm({
  disabled,
  onSubmit,
}: {
  readonly disabled: boolean;
  readonly onSubmit: (work: () => Promise<unknown>, clear?: () => void) => Promise<void>;
}) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit(() => authorizedPost("/api/v1/tickets", { subject, body }), () => {
          setSubject("");
          setBody("");
        });
      }}
    >
      <p style={formHeading}>موضوع کوتاه کافی است.</p>
      <Field label="موضوع" value={subject} onChange={setSubject} />
      <Area label="متن" value={body} onChange={setBody} />
      <button type="submit" disabled={disabled} style={button}>
        ثبت تیکت
      </button>
    </form>
  );
}

function SessionForm({
  disabled,
  onSubmit,
}: {
  readonly disabled: boolean;
  readonly onSubmit: (work: () => Promise<unknown>, clear?: () => void) => Promise<void>;
}) {
  const [label, setLabel] = useState("");
  const [session, setSession] = useState("");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("");
  return (
    <div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void onSubmit(() => authorizedPost("/api/v1/sessions", { label, session }), () => setSession(""));
        }}
      >
        <p style={formHeading}>رشتهٔ نشست بعد از ذخیره پاک می‌شود و در فهرست نمی‌آید.</p>
        <Field label="برچسب نشست" value={label} onChange={setLabel} />
        <Area label="رشته نشست" value={session} onChange={setSession} />
        <button type="submit" disabled={disabled} style={button}>
          ذخیره نشست
        </button>
      </form>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = Number(port);
          void onSubmit(() => authorizedPost("/api/v1/proxies", { host, port: parsed }));
        }}
      >
        <p style={formHeading}>بدون پروکسی سالم، اتصال تلگرام ساخته نمی‌شود.</p>
        <Field label="میزبان پروکسی" value={host} onChange={setHost} />
        <Field label="پورت" value={port} onChange={setPort} />
        <button type="submit" disabled={disabled} style={button}>
          فعال کردن پروکسی
        </button>
      </form>
    </div>
  );
}

function ServiceForm({
  disabled,
  onSubmit,
}: {
  readonly disabled: boolean;
  readonly onSubmit: (work: () => Promise<unknown>, clear?: () => void) => Promise<void>;
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [minQuantity, setMinQuantity] = useState("1");
  const [maxQuantity, setMaxQuantity] = useState("100");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit(() =>
          authorizedPost("/api/v1/services", {
            code,
            name,
            unitPrice,
            minQuantity: Number(minQuantity),
            maxQuantity: Number(maxQuantity),
          }),
        );
      }}
    >
      <p style={formHeading}>خدمت تازه</p>
      <Field label="کد سرویس" value={code} onChange={setCode} />
      <Field label="نام سرویس" value={name} onChange={setName} />
      <Field label="قیمت تومان" value={unitPrice} onChange={setUnitPrice} />
      <Field label="حداقل تعداد" value={minQuantity} onChange={setMinQuantity} />
      <Field label="حداکثر تعداد" value={maxQuantity} onChange={setMaxQuantity} />
      <button type="submit" disabled={disabled} style={button}>
        ساخت سرویس
      </button>
    </form>
  );
}

function ReplyForm({
  rows,
  disabled,
  onSubmit,
}: {
  readonly rows: readonly ShellRow[];
  readonly disabled: boolean;
  readonly onSubmit: (work: () => Promise<unknown>, clear?: () => void) => Promise<void>;
}) {
  const [ticketId, setTicketId] = useState(rows[0]?.id ?? "");
  const [body, setBody] = useState("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit(() => authorizedPost(`/api/v1/tickets/${ticketId}/messages`, { body }), () => setBody(""));
      }}
    >
      <label style={{ display: "block", marginTop: 12 }}>
        <span style={{ color: theme.muted }}>تیکت</span>
        <select value={ticketId} onChange={(event) => setTicketId(event.currentTarget.value)} style={input}>
          {rows.map((row) => (
            <option key={row.id} value={row.id}>
              {row.title}
            </option>
          ))}
        </select>
      </label>
      <Area label="پاسخ" value={body} onChange={setBody} />
      <button type="submit" disabled={disabled || ticketId.length === 0} style={button}>
        ارسال پاسخ
      </button>
    </form>
  );
}

function SettleForm({
  disabled,
  onSubmit,
}: {
  readonly disabled: boolean;
  readonly onSubmit: (work: () => Promise<unknown>, clear?: () => void) => Promise<void>;
}) {
  const [orderId, setOrderId] = useState("");
  const [succeeded, setSucceeded] = useState("0");
  const [reason, setReason] = useState("");
  return (
    <div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void onSubmit(() =>
            authorizedPost(`/api/v1/orders/${orderId}/settle`, { succeeded: Number(succeeded) }),
          );
        }}
      >
        <p style={formHeading}>شناسه را از کارت سفارش بردارید. تعداد موفق، بقیه را آزاد می‌کند.</p>
        <Field label="شناسه سفارش" value={orderId} onChange={setOrderId} />
        <Field label="تعداد موفق" value={succeeded} onChange={setSucceeded} />
        <button type="submit" disabled={disabled} style={button}>
          ثبت نتیجه
        </button>
      </form>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void onSubmit(() => authorizedPost(`/api/v1/orders/${orderId}/refund`, { reason }));
        }}
      >
        <Field label="دلیل بازگشت" value={reason} onChange={setReason} />
        <button type="submit" disabled={disabled} style={button}>
          بازگشت وجه
        </button>
      </form>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <label style={{ display: "block", marginTop: 12 }}>
      <span style={{ color: theme.muted }}>{label}</span>
      <input value={value} onChange={(event) => onChange(event.currentTarget.value)} style={input} />
    </label>
  );
}

function Area({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <label style={{ display: "block", marginTop: 12 }}>
      <span style={{ color: theme.muted }}>{label}</span>
      <textarea value={value} onChange={(event) => onChange(event.currentTarget.value)} style={area} />
    </label>
  );
}

interface ServiceChoice {
  readonly id: string;
  readonly name: string;
  readonly unitPrice: string;
}

function readServices(value: unknown): ServiceChoice[] {
  if (typeof value !== "object" || value === null) {
    return [];
  }
  let items: unknown;
  for (const [key, field] of Object.entries(value)) {
    if (key === "items") {
      items = field;
    }
  }
  if (!Array.isArray(items)) {
    return [];
  }
  const choices: ServiceChoice[] = [];
  for (const item of items) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const id = textField(item, "id");
    const name = textField(item, "name");
    const unitPrice = textField(item, "unitPrice");
    if (id === null || name === null || unitPrice === null) {
      continue;
    }
    choices.push({ id, name, unitPrice });
  }
  return choices;
}

function textField(value: object, key: string): string | null {
  for (const [entryKey, entryValue] of Object.entries(value)) {
    if (entryKey === key && typeof entryValue === "string" && entryValue.length > 0) {
      return entryValue;
    }
  }
  return null;
}

function randomKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let text = "";
  for (const byte of bytes) {
    text += byte.toString(16).padStart(2, "0");
  }
  return text;
}

function readReceipt(file: File): Promise<{ mime: string; receiptBase64: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("request_failed"));
        return;
      }
      const marker = result.indexOf(",");
      const mime = file.type.length > 0 ? file.type : "application/octet-stream";
      resolve({ mime, receiptBase64: marker >= 0 ? result.slice(marker + 1) : result });
    };
    reader.onerror = () => reject(new Error("request_failed"));
    reader.readAsDataURL(file);
  });
}

const button: {
  readonly marginTop: number;
  readonly background: string;
  readonly color: string;
  readonly width: "100%";
  readonly border: string;
  readonly borderRadius: number;
  readonly padding: string;
  readonly font: string;
} = {
  marginTop: 12,
  background: theme.accent,
  color: theme.background,
  width: "100%",
  border: "0",
  borderRadius: 12,
  padding: "12px 14px",
  font: "inherit",
};

const input: {
  readonly display: "block";
  readonly width: "100%";
  readonly marginTop: number;
  readonly boxSizing: "border-box";
  readonly background: string;
  readonly color: string;
  readonly border: string;
  readonly borderRadius: number;
  readonly padding: string;
  readonly font: string;
} = {
  display: "block",
  width: "100%",
  marginTop: 6,
  boxSizing: "border-box",
  background: theme.background,
  color: theme.text,
  border: `1px solid ${theme.line}`,
  borderRadius: 12,
  padding: "10px 12px",
  font: "inherit",
};

const area: {
  readonly display: "block";
  readonly width: "100%";
  readonly marginTop: number;
  readonly boxSizing: "border-box";
  readonly background: string;
  readonly color: string;
  readonly border: string;
  readonly borderRadius: number;
  readonly padding: string;
  readonly font: string;
  readonly minHeight: number;
  readonly resize: "vertical";
} = {
  display: "block",
  width: "100%",
  marginTop: 6,
  boxSizing: "border-box",
  background: theme.background,
  color: theme.text,
  border: `1px solid ${theme.line}`,
  borderRadius: 12,
  padding: "10px 12px",
  font: "inherit",
  minHeight: 96,
  resize: "vertical",
};

const panel: {
  readonly marginTop: number;
  readonly background: string;
  readonly border: string;
  readonly borderRadius: number;
  readonly padding: string;
} = {
  marginTop: 16,
  background: theme.surface,
  border: `1px solid ${theme.line}`,
  borderRadius: 16,
  padding: "16px",
};

const panelTitle: {
  readonly margin: 0;
  readonly fontSize: number;
  readonly fontWeight: number;
} = {
  margin: 0,
  fontSize: 18,
  fontWeight: 500,
};

const formHeading: {
  readonly margin: string;
  readonly color: string;
  readonly lineHeight: number;
  readonly fontSize: number;
} = {
  margin: "12px 0 0",
  color: theme.muted,
  lineHeight: 1.7,
  fontSize: 13,
};
