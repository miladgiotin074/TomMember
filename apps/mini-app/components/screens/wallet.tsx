"use client";

import { useEffect, useRef, useState } from "react";
import { download, get, newIdempotencyKey, post } from "../../lib/api";
import { useResource } from "../../lib/data";
import { cardGroups, dateTime, fileSize, grouped, ibanGroups, toman } from "../../lib/format";
import { messageFor } from "../../lib/messages";
import { prepareReceipt, type PreparedReceipt } from "../../lib/receipt";
import { readDestination, readMutation, readPayment, readShellView, type PaymentDetail } from "../../lib/resources";
import { copyText, haptic } from "../../lib/telegram";
import { useAction, useApp, useDirty } from "../app-context";
import { Icon } from "../icons";
import { SectionList } from "../rows";
import {
  AmountInput,
  Button,
  Card,
  ConfirmSheet,
  Details,
  EmptyState,
  ErrorState,
  ListSkeleton,
  Page,
  Pill,
  Segmented,
  Skeleton,
  Spinner,
  TextArea,
} from "../ui";

type WalletView = "ledger" | "payments";

export function WalletTab() {
  const { push } = useApp();
  const [view, setView] = useState<WalletView>("ledger");
  const [filter, setFilter] = useState<string | null>(null);
  const wallet = useResource("shell:wallet", (signal) => get("/api/v1/shell/wallet", readShellView, { signal }));
  const lines = wallet.data?.lines ?? [];
  const available = lines.find((line) => line.key === "available");
  const reserved = lines.find((line) => line.key === "reserved");
  return (
    <div className="stack">
      <section className="hero hero-compact">
        <p className="hero-label">{available?.label ?? "موجودی قابل استفاده"}</p>
        {wallet.data === null ? (
          <span className="hero-amount">
            <Spinner size={22} />
          </span>
        ) : (
          <p className="hero-amount">{available?.value ?? "۰ تومان"}</p>
        )}
        {reserved === undefined || reserved.value.startsWith("۰") ? null : (
          <p className="hero-sub">
            {reserved.label}: {reserved.value}
          </p>
        )}
        <div className="hero-actions hero-actions-single">
          <button
            type="button"
            className="hero-action"
            onClick={() => {
              haptic.tap();
              push({ kind: "topup" });
            }}
          >
            <Icon name="plus" size={20} />
            شارژ کیف پول
          </button>
        </div>
      </section>
      <Segmented
        label="نمایش"
        value={view}
        onChange={setView}
        options={[
          { key: "ledger", label: "تراکنش‌ها" },
          { key: "payments", label: "رسیدها" },
        ]}
      />
      {view === "ledger" ? (
        <SectionList section="wallet" filter={null} onFilter={() => undefined} />
      ) : (
        <SectionList section="payments" filter={filter} onFilter={setFilter} />
      )}
    </div>
  );
}

export function PaymentsTab() {
  const [filter, setFilter] = useState<string | null>(null);
  return <SectionList section="payments" filter={filter} onFilter={setFilter} />;
}

const presets = ["100000", "200000", "500000", "1000000"];

export function TopupPage({ amount: initialAmount }: { readonly amount?: string | undefined }) {
  const { replace } = useApp();
  const destination = useResource("settings:payment", (signal) => get("/api/v1/settings/payment", readDestination, { signal }));
  const [amount, setAmount] = useState(initialAmount ?? "");
  const [note, setNote] = useState("");
  const [receipt, setReceipt] = useState<PreparedReceipt | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const keyRef = useRef(newIdempotencyKey());
  const inputRef = useRef<HTMLInputElement>(null);
  const action = useAction();
  useDirty(receipt !== null || amount.length > 0);

  useEffect(() => {
    keyRef.current = newIdempotencyKey();
  }, [amount, receipt]);

  useEffect(
    () => () => {
      if (receipt?.previewUrl) {
        URL.revokeObjectURL(receipt.previewUrl);
      }
    },
    [receipt],
  );

  const choose = async (file: File | undefined) => {
    if (file === undefined) {
      return;
    }
    setFileError(null);
    setPreparing(true);
    try {
      setReceipt(await prepareReceipt(file));
      haptic.success();
    } catch (error) {
      haptic.error();
      setFileError(messageFor(error));
    } finally {
      setPreparing(false);
      if (inputRef.current !== null) {
        inputRef.current.value = "";
      }
    }
  };

  const target = destination.data;
  const amountOk = amount.length > 0 && BigInt(amount) >= 1000n;
  const canSubmit = target?.configured === true && amountOk && receipt !== null && !preparing;

  const submit = () => {
    if (!canSubmit || receipt === null) {
      return;
    }
    void action.run(
      () =>
        post(
          "/api/v1/payments",
          { amount, mime: receipt.mime, receiptBase64: receipt.base64, ...(note.trim().length === 0 ? {} : { note: note.trim() }) },
          readMutation,
          { idempotencyKey: keyRef.current },
        ),
      {
        success: "رسید ثبت شد؛ پس از بررسی، کیف پول شارژ می‌شود",
        then: (result) => {
          setReceipt(null);
          setAmount("");
          replace({ kind: "payment", id: result.id });
        },
      },
    );
  };

  if (target === null) {
    return (
      <Page title="شارژ کیف پول">
        {destination.error === null ? (
          <div className="stack">
            <Skeleton height={150} radius={20} />
            <Skeleton height={56} radius={14} />
          </div>
        ) : (
          <ErrorState error={destination.error} onRetry={destination.reload} />
        )}
      </Page>
    );
  }

  if (!target.configured) {
    return (
      <Page title="شارژ کیف پول">
        <EmptyState
          icon="card"
          title="شارژ با کارت فعلاً ممکن نیست"
          text="کارت مقصد هنوز تنظیم نشده است. لطفاً کمی بعد دوباره سر بزنید یا با پشتیبانی گفتگو کنید."
        />
      </Page>
    );
  }

  return (
    <Page
      title="شارژ کیف پول"
      subtitle="کارت‌به‌کارت و ارسال رسید"
      footer={
        <Button busy={action.busy} disabled={!canSubmit} onClick={submit} icon="upload">
          {amountOk ? `ارسال رسید ${toman(amount)}` : "ارسال رسید"}
        </Button>
      }
    >
      <div className="stack">
        <ol className="flow">
          <li>
            <span className="flow-step">۱</span>
            <div className="flow-body">
              <strong>مبلغ را به این کارت واریز کنید</strong>
              <Card className="bank-card">
                {target.cardNumber === null ? null : (
                  <CopyLine label="شمارهٔ کارت" value={cardGroups(target.cardNumber)} copyValue={target.cardNumber} large />
                )}
                {target.holder === null ? null : <CopyLine label="به نام" value={target.holder} />}
                {target.bank === null ? null : <CopyLine label="بانک" value={target.bank} plain />}
                {target.sheba === null ? null : <CopyLine label="شبا" value={ibanGroups(target.sheba)} copyValue={target.sheba} ltr />}
                {target.note === null ? null : <p className="bank-note">{target.note}</p>}
              </Card>
            </div>
          </li>
          <li>
            <span className="flow-step">۲</span>
            <div className="flow-body">
              <AmountInput
                label="مبلغ واریزی"
                value={amount}
                onChange={setAmount}
                presets={presets}
                error={amount.length > 0 && !amountOk ? "حداقل مبلغ ۱٬۰۰۰ تومان است" : null}
                hint="همان مبلغی که در رسید آمده است."
              />
            </div>
          </li>
          <li>
            <span className="flow-step">۳</span>
            <div className="flow-body">
              <span className="field-label">عکس رسید</span>
              <input
                ref={inputRef}
                type="file"
                accept="image/*,application/pdf"
                hidden
                onChange={(event) => void choose(event.target.files?.[0])}
              />
              {receipt === null ? (
                <button type="button" className="dropzone" onClick={() => inputRef.current?.click()} disabled={preparing}>
                  {preparing ? <Spinner size={26} /> : <Icon name="upload" size={28} />}
                  <strong>{preparing ? "در حال آماده‌سازی…" : "انتخاب عکس یا PDF رسید"}</strong>
                  <small>عکس‌ها پیش از ارسال کوچک می‌شوند؛ حداکثر ۱٫۵ مگابایت.</small>
                </button>
              ) : (
                <div className="receipt-preview">
                  {receipt.previewUrl === null ? (
                    <div className="receipt-file">
                      <Icon name="file" size={28} />
                      <span>{receipt.name}</span>
                    </div>
                  ) : (
                    <img src={receipt.previewUrl} alt="پیش‌نمایش رسید" />
                  )}
                  <div className="receipt-bar">
                    <span>{fileSize(receipt.bytes)}</span>
                    <button type="button" onClick={() => inputRef.current?.click()}>
                      تغییر فایل
                    </button>
                  </div>
                </div>
              )}
              {fileError === null ? null : (
                <span className="field-hint field-error" role="alert">
                  {fileError}
                </span>
              )}
            </div>
          </li>
        </ol>
        <TextArea
          label="توضیح (اختیاری)"
          rows={2}
          maxLength={500}
          placeholder="مثلاً چهار رقم آخر کارت مبدأ"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
    </Page>
  );
}

function CopyLine({
  label,
  value,
  copyValue,
  large = false,
  ltr = false,
  plain = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly copyValue?: string;
  readonly large?: boolean;
  readonly ltr?: boolean;
  readonly plain?: boolean;
}) {
  const { toast } = useApp();
  return (
    <div className="copy-line">
      <span className="copy-label">{label}</span>
      <span className={`copy-value ${large ? "copy-large" : ""} ${ltr || large ? "ltr" : ""}`}>{value}</span>
      {plain ? null : (
        <button
          type="button"
          className="copy-button"
          aria-label={`کپی ${label}`}
          onClick={() => {
            void copyText(copyValue ?? value).then((copied) => {
              if (copied) {
                haptic.success();
                toast(`${label} کپی شد`, "positive");
              } else {
                toast("کپی ممکن نشد؛ متن را نگه دارید و کپی کنید.", "warning");
              }
            });
          }}
        >
          <Icon name="copy" size={18} />
        </button>
      )}
    </div>
  );
}

const rejectReasons = ["مبلغ با رسید یکی نیست", "رسید ناخوانا است", "واریزی پیدا نشد", "رسید تکراری است"];

export function PaymentPage({ id }: { readonly id: string }) {
  const { staff, push } = useApp();
  const payment = useResource(`payment:${id}`, (signal) => get(`/api/v1/payments/${id}`, readPayment, { signal }));
  const [sheet, setSheet] = useState<"approve" | "reject" | null>(null);
  const data = payment.data;
  if (data === null) {
    return (
      <Page title="رسید">
        {payment.error === null ? (
          <div className="stack">
            <Skeleton height={120} radius={20} />
            <Skeleton height={260} radius={20} />
          </div>
        ) : (
          <ErrorState error={payment.error} onRetry={payment.reload} />
        )}
      </Page>
    );
  }
  const reviewing = staff && (data.can.approve || data.can.reject);
  return (
    <Page
      title="رسید شارژ"
      subtitle={dateTime(data.createdAt)}
      footer={
        reviewing ? (
          <div className="button-row">
            {data.can.reject ? (
              <Button variant="danger" onClick={() => setSheet("reject")}>
                رد رسید
              </Button>
            ) : null}
            {data.can.approve ? (
              <Button icon="check" onClick={() => setSheet("approve")}>
                تأیید و شارژ
              </Button>
            ) : null}
          </div>
        ) : undefined
      }
    >
      <div className="stack">
        <Card className="payment-summary">
          <div className="payment-amount">
            <span>{grouped(data.amount)}</span>
            <small>تومان</small>
          </div>
          <Pill status={data.status} />
          {data.status.code === "pending" && !staff ? (
            <p className="muted small center">رسید در صف بررسی است؛ نتیجه را در ربات هم خبر می‌دهیم.</p>
          ) : null}
        </Card>
        <Card>
          <Details
            items={[
              data.customer === null
                ? null
                : [
                    "مشتری",
                    <button
                      type="button"
                      className="link"
                      key="customer"
                      onClick={() => push({ kind: "customer", id: data.customer?.id ?? "" })}
                    >
                      {data.customer.name}
                    </button>,
                  ],
              ["ثبت", dateTime(data.createdAt)],
              data.reviewedAt === null ? null : ["بررسی", dateTime(data.reviewedAt)],
              data.note === null ? null : ["توضیح مشتری", data.note],
              data.reviewNote === null ? null : ["نتیجهٔ بررسی", data.reviewNote],
            ]}
          />
        </Card>
        {data.receipt === null ? null : <ReceiptView payment={data} />}
      </div>
      {staff ? <ReviewSheets payment={data} sheet={sheet} onClose={() => setSheet(null)} /> : null}
    </Page>
  );
}

function ReceiptView({ payment }: { readonly payment: PaymentDetail }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const pdf = payment.receipt?.mime === "application/pdf";
  useEffect(() => {
    let created: string | null = null;
    const controller = new AbortController();
    setError(null);
    download(`/api/v1/payments/${payment.id}/receipt`, { signal: controller.signal }).then(
      (blob) => {
        created = URL.createObjectURL(blob);
        setUrl(created);
      },
      (reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(reason);
        }
      },
    );
    return () => {
      controller.abort();
      if (created !== null) {
        URL.revokeObjectURL(created);
      }
    };
  }, [payment.id, attempt]);
  if (error !== null) {
    return <ErrorState error={error} onRetry={() => setAttempt((value) => value + 1)} />;
  }
  if (url === null) {
    return <Skeleton height={260} radius={20} />;
  }
  return (
    <div className="receipt-preview">
      {pdf ? (
        <a className="receipt-file" href={url} target="_blank" rel="noreferrer">
          <Icon name="file" size={28} />
          <span>باز کردن PDF رسید</span>
        </a>
      ) : (
        <a href={url} target="_blank" rel="noreferrer" aria-label="بزرگ‌نمایی رسید">
          <img src={url} alt="عکس رسید" />
        </a>
      )}
      <div className="receipt-bar">
        <span>{payment.receipt === null ? "" : fileSize(payment.receipt.sizeBytes)}</span>
        <span className="muted">برای بزرگ‌نمایی بزنید</span>
      </div>
    </div>
  );
}

function ReviewSheets({
  payment,
  sheet,
  onClose,
}: {
  readonly payment: PaymentDetail;
  readonly sheet: "approve" | "reject" | null;
  readonly onClose: () => void;
}) {
  const action = useAction();
  const [note, setNote] = useState("");
  return (
    <>
      <ConfirmSheet
        open={sheet === "approve"}
        onClose={onClose}
        title="تأیید رسید"
        text={`${toman(payment.amount)} به کیف پول ${payment.customer?.name ?? "مشتری"} اضافه می‌شود. پیش از تأیید، واریز را در حساب بانکی بررسی کنید.`}
        confirm="تأیید و شارژ"
        busy={action.busy}
        onConfirm={() =>
          void action.run(() => post(`/api/v1/payments/${payment.id}/approve`, {}, readMutation), {
            success: "کیف پول شارژ شد",
            then: onClose,
          })
        }
      />
      <ConfirmSheet
        open={sheet === "reject"}
        onClose={onClose}
        title="رد رسید"
        text="دلیل رد برای مشتری فرستاده می‌شود."
        confirm="رد رسید"
        tone="danger"
        busy={action.busy}
        onConfirm={() => {
          if (note.trim().length === 0) {
            return;
          }
          void action.run(() => post(`/api/v1/payments/${payment.id}/reject`, { note: note.trim() }, readMutation), {
            success: "رسید رد شد",
            then: onClose,
          });
        }}
      >
        <div className="chips chips-wrap">
          {rejectReasons.map((reason) => (
            <button type="button" key={reason} className="chip" aria-pressed={note === reason} onClick={() => setNote(reason)}>
              {reason}
            </button>
          ))}
        </div>
        <TextArea label="دلیل" rows={2} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} />
      </ConfirmSheet>
    </>
  );
}

export function PaymentsSkeleton() {
  return <ListSkeleton rows={4} />;
}
