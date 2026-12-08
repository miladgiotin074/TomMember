"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { get, newIdempotencyKey, post } from "../../lib/api";
import { useRefreshTick, useResource } from "../../lib/data";
import { dateTime, digits, grouped, splitLines, toman } from "../../lib/format";
import { messageFor } from "../../lib/messages";
import {
  readMutation,
  readOrder,
  readQuote,
  readServices,
  type OrderDetail,
  type OrderQuote,
  type ServiceItem,
} from "../../lib/resources";
import { haptic } from "../../lib/telegram";
import { useAction, useApp, useDirty } from "../app-context";
import { Icon } from "../icons";
import { SectionList } from "../rows";
import {
  Button,
  Card,
  ConfirmSheet,
  Details,
  EmptyState,
  ErrorState,
  ListSkeleton,
  NumberInput,
  Page,
  Pill,
  Progress,
  SectionTitle,
  Skeleton,
  Spinner,
  TextArea,
} from "../ui";

export function OrdersTab() {
  const { staff, push } = useApp();
  const [filter, setFilter] = useState<string | null>(null);
  return (
    <SectionList
      section="orders"
      filter={filter}
      onFilter={setFilter}
      emptyAction={
        staff ? undefined : (
          <Button icon="plus" size="sm" block={false} onClick={() => push({ kind: "orderNew" })}>
            ثبت اولین سفارش
          </Button>
        )
      }
    />
  );
}

const maxLines = 2000;

export function OrderNewPage() {
  const { push, replace } = useApp();
  const services = useResource("services", (signal) => get("/api/v1/services", readServices, { signal }));
  const active = useMemo(() => (services.data ?? []).filter((service) => service.active), [services.data]);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const keyRef = useRef(newIdempotencyKey());
  const action = useAction();
  useDirty(text.trim().length > 0);

  const service: ServiceItem | null = active.find((item) => item.id === serviceId) ?? (active.length === 1 ? (active[0] ?? null) : null);
  // Background refreshes replace the service objects; only a different choice should re-quote.
  const serviceKey = service === null ? null : `${service.id}:${service.unitPrice}:${service.minQuantity}:${service.maxQuantity}`;
  const chosenId = service?.id ?? null;
  const lines = useMemo(() => splitLines(text).map((line) => line.slice(0, 40)), [text]);
  const tooMany = lines.length > maxLines;
  // A wallet top-up or a price change elsewhere triggers a refresh round: quote the same list again.
  const round = useRefreshTick();
  const intentRef = useRef<string | null>(null);

  useEffect(() => {
    const intent = serviceKey === null ? null : [serviceKey, ...lines].join("|");
    const sameIntent = intent !== null && intent === intentRef.current;
    intentRef.current = intent;
    if (!sameIntent) {
      setQuote(null);
      setQuoteError(null);
    }
    if (chosenId === null || serviceKey === null || lines.length === 0 || tooMany) {
      setQuoting(false);
      return;
    }
    setQuoting(true);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      post("/api/v1/orders/quote", { serviceId: chosenId, lines }, readQuote, { signal: controller.signal }).then(
        (value) => {
          setQuote(value);
          setQuoting(false);
        },
        (error: unknown) => {
          if (!controller.signal.aborted) {
            setQuoteError(messageFor(error));
            setQuoting(false);
          }
        },
      );
    }, sameIntent ? 0 : 450);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [chosenId, serviceKey, lines, tooMany, round]);

  // A changed list is a new intent; a retry of the same list keeps its key.
  useEffect(() => {
    keyRef.current = newIdempotencyKey();
  }, [chosenId, lines]);

  const shortfall = quote !== null && !quote.sufficient ? BigInt(quote.total) - BigInt(quote.available) : 0n;
  const canSubmit = service !== null && quote !== null && quote.valid > 0 && quote.quantityOk && quote.sufficient && !quoting;

  const submit = () => {
    if (service === null || !canSubmit) {
      return;
    }
    void action.run(
      () =>
        post("/api/v1/orders", { serviceId: service.id, lines }, readMutation, { idempotencyKey: keyRef.current }),
      {
        success: "سفارش ثبت شد",
        then: (result) => {
          setText("");
          replace({ kind: "order", id: result.id });
        },
      },
    );
  };

  if (services.data === null) {
    return (
      <Page title="سفارش تازه">
        {services.error === null ? <ListSkeleton rows={2} /> : <ErrorState error={services.error} onRetry={services.reload} />}
      </Page>
    );
  }

  if (active.length === 0) {
    return (
      <Page title="سفارش تازه">
        <EmptyState icon="box" title="فعلاً خدمتی فعال نیست" text="به‌زودی خدمت‌ها فعال می‌شوند. اگر سؤالی دارید با پشتیبانی گفتگو کنید." />
      </Page>
    );
  }

  return (
    <Page
      title="سفارش تازه"
      subtitle={service === null ? "یک خدمت انتخاب کنید" : service.name}
      footer={
        <div className="stack-sm">
          {quote !== null && !quote.sufficient ? (
            <Button
              variant="secondary"
              icon="wallet"
              onClick={() => push({ kind: "topup", amount: shortfall > 0n ? shortfall.toString() : undefined })}
            >
              شارژ {toman(shortfall)} و ادامه
            </Button>
          ) : null}
          <Button busy={action.busy} disabled={!canSubmit} onClick={submit}>
            {quote === null || quote.valid === 0 ? "ثبت سفارش" : `ثبت سفارش · ${toman(quote.total)}`}
          </Button>
        </div>
      }
    >
      <div className="stack">
        {active.length > 1 ? (
          <div className="choice-list" role="radiogroup" aria-label="خدمت">
            {active.map((item) => (
              <button
                type="button"
                key={item.id}
                role="radio"
                aria-checked={service?.id === item.id}
                className="choice"
                onClick={() => {
                  haptic.select();
                  setServiceId(item.id);
                }}
              >
                <span className="choice-mark" aria-hidden="true" />
                <span className="choice-main">
                  <strong>{item.name}</strong>
                  <small>
                    {digits(item.minQuantity)} تا {digits(item.maxQuantity)} شماره
                    {item.description === null ? "" : ` · ${item.description}`}
                  </small>
                </span>
                <span className="choice-price">
                  {grouped(item.unitPrice)}
                  <small>تومان / شماره</small>
                </span>
              </button>
            ))}
          </div>
        ) : service === null ? null : (
          <Card className="service-card">
            <div>
              <strong>{service.name}</strong>
              <small>
                {digits(service.minQuantity)} تا {digits(service.maxQuantity)} شماره
                {service.description === null ? "" : ` · ${service.description}`}
              </small>
            </div>
            <span className="choice-price">
              {grouped(service.unitPrice)}
              <small>تومان / شماره</small>
            </span>
          </Card>
        )}

        <TextArea
          label="شماره‌ها"
          ltr
          rows={8}
          autoGrow
          placeholder={"+989121234567\n09351234567\n…"}
          value={text}
          onChange={(event) => setText(event.target.value)}
          hint={
            tooMany
              ? undefined
              : "هر شماره در یک خط. ارقام فارسی، فاصله و خط تیره مشکلی ندارد؛ تکراری‌ها و شماره‌های نامعتبر حساب نمی‌شوند."
          }
          error={tooMany ? `حداکثر ${digits(maxLines)} خط در هر سفارش` : null}
        />

        {lines.length === 0 || service === null ? null : (
          <QuoteCard quote={quote} quoting={quoting} error={quoteError} lineCount={lines.length} />
        )}
      </div>
    </Page>
  );
}

function QuoteCard({
  quote,
  quoting,
  error,
  lineCount,
}: {
  readonly quote: OrderQuote | null;
  readonly quoting: boolean;
  readonly error: string | null;
  readonly lineCount: number;
}) {
  if (error !== null) {
    return (
      <div className="callout" data-tone="negative">
        <Icon name="alert" />
        <span>{error}</span>
      </div>
    );
  }
  if (quote === null) {
    return (
      <Card className="quote">
        <div className="quote-head">
          <span>{digits(lineCount)} خط</span>
          {quoting ? <Spinner size={16} /> : null}
        </div>
        <Skeleton height={12} width="60%" />
      </Card>
    );
  }
  const skipped = quote.rejected + quote.duplicates + quote.suppressed;
  return (
    <Card className="quote">
      <div className="quote-counts">
        <span data-tone="positive">
          <strong>{digits(quote.valid)}</strong> معتبر
        </span>
        {quote.duplicates > 0 ? (
          <span>
            <strong>{digits(quote.duplicates)}</strong> تکراری
          </span>
        ) : null}
        {quote.rejected > 0 ? (
          <span data-tone="negative">
            <strong>{digits(quote.rejected)}</strong> نامعتبر
          </span>
        ) : null}
        {quote.suppressed > 0 ? (
          <span>
            <strong>{digits(quote.suppressed)}</strong> مستثنا
          </span>
        ) : null}
        {quoting ? <Spinner size={16} /> : null}
      </div>
      <Details
        items={[
          ["قیمت هر شماره", toman(quote.unitPrice)],
          ["هزینهٔ کل", <strong key="total">{toman(quote.total)}</strong>],
          ["موجودی شما", toman(quote.available)],
        ]}
      />
      {!quote.quantityOk ? (
        <p className="quote-note" data-tone="warning">
          تعداد شماره‌های معتبر باید بین {digits(quote.minQuantity)} و {digits(quote.maxQuantity)} باشد.
        </p>
      ) : null}
      {quote.quantityOk && !quote.sufficient ? (
        <p className="quote-note" data-tone="warning">
          موجودی کافی نیست؛ {toman(BigInt(quote.total) - BigInt(quote.available))} کم دارید.
        </p>
      ) : null}
      {skipped > 0 && quote.valid > 0 ? (
        <p className="quote-note">فقط برای {digits(quote.valid)} شمارهٔ معتبر هزینه رزرو می‌شود.</p>
      ) : null}
    </Card>
  );
}

const itemStatus: Readonly<Record<string, { readonly label: string; readonly tone: "positive" | "negative" | "neutral" | "info" }>> = {
  pending: { label: "در صف", tone: "neutral" },
  queued: { label: "در صف", tone: "neutral" },
  processing: { label: "در حال انجام", tone: "info" },
  succeeded: { label: "انجام شد", tone: "positive" },
  success: { label: "انجام شد", tone: "positive" },
  failed: { label: "ناموفق", tone: "negative" },
  skipped: { label: "لغو", tone: "neutral" },
};

export function OrderPage({ id }: { readonly id: string }) {
  const { staff, push } = useApp();
  const order = useResource(`order:${id}`, (signal) => get(`/api/v1/orders/${id}`, readOrder, { signal }));
  const [sheet, setSheet] = useState<"cancel" | "settle" | "refund" | null>(null);
  const [showAll, setShowAll] = useState(false);
  const data = order.data;

  if (data === null) {
    return (
      <Page title="سفارش">
        {order.error === null ? (
          <div className="stack">
            <Skeleton height={150} radius={20} />
            <ListSkeleton rows={3} />
          </div>
        ) : (
          <ErrorState error={order.error} onRetry={order.reload} />
        )}
      </Page>
    );
  }

  const settled = data.quantities.succeeded > 0 || data.quantities.failed > 0;
  const items = showAll ? data.items : data.items.slice(0, 12);
  const actions = [
    data.can.settle && staff ? { key: "settle" as const, label: "ثبت نتیجه", variant: "primary" as const } : null,
    data.can.refund && staff ? { key: "refund" as const, label: "بازگشت وجه", variant: "secondary" as const } : null,
    data.can.cancel ? { key: "cancel" as const, label: "لغو سفارش", variant: "danger" as const } : null,
  ].filter((entry) => entry !== null);

  return (
    <Page
      title={`سفارش ${data.shortId}`}
      subtitle={dateTime(data.createdAt)}
      footer={
        actions.length === 0 ? undefined : (
          <div className="button-row">
            {actions.map((entry) => (
              <Button key={entry.key} variant={entry.variant} onClick={() => setSheet(entry.key)}>
                {entry.label}
              </Button>
            ))}
          </div>
        )
      }
    >
      <div className="stack">
        <Card className="order-summary">
          <div className="order-summary-head">
            <div>
              <strong>{data.service.name}</strong>
              {data.customer === null ? null : (
                <button type="button" className="link" onClick={() => push({ kind: "customer", id: data.customer?.id ?? "" })}>
                  {data.customer.name}
                </button>
              )}
            </div>
            <Pill status={data.status} />
          </div>
          <div className="order-figure">
            <span>
              <strong>{digits(data.quantities.valid)}</strong> شمارهٔ معتبر
            </span>
            <span className="order-total">{toman(data.amounts.total)}</span>
          </div>
          {settled ? (
            <div className="stack-xs">
              <Progress value={data.quantities.succeeded} max={data.quantities.valid} />
              <span className="muted small">
                {digits(data.quantities.succeeded)} موفق
                {data.quantities.failed > 0 ? ` · ${digits(data.quantities.failed)} ناموفق` : ""}
              </span>
            </div>
          ) : null}
          {data.cancelReason === null ? null : <p className="callout-inline">دلیل لغو: {data.cancelReason}</p>}
        </Card>

        <SectionTitle>صورت‌حساب</SectionTitle>
        <Card>
          <Details
            items={[
              ["قیمت هر شماره", toman(data.amounts.unitPrice)],
              ["مبلغ کل", toman(data.amounts.total)],
              data.amounts.reserved === "0" ? null : ["رزرو شده", toman(data.amounts.reserved)],
              data.amounts.captured === "0" ? null : ["برداشت شده", toman(data.amounts.captured)],
              data.amounts.released === "0" ? null : ["آزاد شده", toman(data.amounts.released)],
              data.amounts.refunded === "0" ? null : ["بازگشت داده شده", toman(data.amounts.refunded)],
              ["وضعیت تسویه", data.settlement.label],
            ]}
          />
        </Card>

        {data.events.length === 0 ? null : (
          <>
            <SectionTitle>تاریخچه</SectionTitle>
            <Card>
              <ol className="timeline">
                {data.events.map((event, index) => (
                  <li key={`${event.time}-${index}`}>
                    <span>{event.label}</span>
                    <small>{dateTime(event.time)}</small>
                  </li>
                ))}
              </ol>
            </Card>
          </>
        )}

        {data.items.length === 0 ? null : (
          <>
            <SectionTitle>
              شماره‌ها <span className="muted">({digits(data.itemCount)})</span>
            </SectionTitle>
            <div className="list">
              {items.map((item) => {
                const status = itemStatus[item.status] ?? { label: item.status, tone: "neutral" as const };
                return (
                  <div className="row row-compact" key={item.lineNo}>
                    <span className="line-no">{digits(item.lineNo)}</span>
                    <span className="row-main mono">{item.mask}</span>
                    <span className="pill" data-tone={status.tone}>
                      {status.label}
                    </span>
                  </div>
                );
              })}
            </div>
            {data.items.length > items.length ? (
              <Button variant="ghost" onClick={() => setShowAll(true)}>
                نمایش همهٔ {digits(data.items.length)} شماره
              </Button>
            ) : null}
            {data.itemCount > data.items.length ? (
              <p className="muted small center">
                {digits(data.items.length)} شمارهٔ اول نمایش داده شده است.
              </p>
            ) : null}
          </>
        )}
      </div>

      <CancelSheet order={data} open={sheet === "cancel"} onClose={() => setSheet(null)} />
      {staff ? <SettleSheet order={data} open={sheet === "settle"} onClose={() => setSheet(null)} /> : null}
      {staff ? <RefundSheet order={data} open={sheet === "refund"} onClose={() => setSheet(null)} /> : null}
    </Page>
  );
}

function CancelSheet({ order, open, onClose }: { readonly order: OrderDetail; readonly open: boolean; readonly onClose: () => void }) {
  const { staff } = useApp();
  const action = useAction();
  const [reason, setReason] = useState("");
  return (
    <ConfirmSheet
      open={open}
      onClose={onClose}
      title="لغو سفارش"
      text={`مبلغ رزرو شده (${toman(order.amounts.reserved)}) به کیف پول ${staff ? "مشتری" : "شما"} برمی‌گردد.`}
      confirm="لغو سفارش"
      tone="danger"
      busy={action.busy}
      onConfirm={() =>
        void action.run(
          () => post(`/api/v1/orders/${order.id}/cancel`, reason.trim().length === 0 ? {} : { reason: reason.trim() }, readMutation),
          { success: "سفارش لغو شد", then: onClose },
        )
      }
    >
      <TextArea
        label="دلیل (اختیاری)"
        rows={2}
        maxLength={300}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
    </ConfirmSheet>
  );
}

function SettleSheet({ order, open, onClose }: { readonly order: OrderDetail; readonly open: boolean; readonly onClose: () => void }) {
  const action = useAction();
  const [succeeded, setSucceeded] = useState(String(order.quantities.valid));
  const value = succeeded.length === 0 ? Number.NaN : Number(succeeded);
  const valid = Number.isInteger(value) && value >= 0 && value <= order.quantities.valid;
  const captured = valid ? BigInt(order.amounts.unitPrice) * BigInt(value) : 0n;
  return (
    <ConfirmSheet
      open={open}
      onClose={onClose}
      title="ثبت نتیجهٔ سفارش"
      text="به ازای هر شمارهٔ موفق از رزرو برداشت می‌شود و باقی‌مانده به کیف پول مشتری برمی‌گردد."
      confirm="ثبت نتیجه"
      busy={action.busy}
      onConfirm={() => {
        if (!valid) {
          return;
        }
        void action.run(() => post(`/api/v1/orders/${order.id}/settle`, { succeeded: value }, readMutation), {
          success: "نتیجه ثبت شد",
          then: onClose,
        });
      }}
    >
      <NumberInput
        label={`تعداد موفق (از ${digits(order.quantities.valid)})`}
        value={succeeded}
        max={order.quantities.valid}
        onChange={setSucceeded}
        error={succeeded.length > 0 && !valid ? "عدد خارج از بازه است" : null}
      />
      <div className="chips chips-tight">
        <button type="button" className="chip" onClick={() => setSucceeded(String(order.quantities.valid))}>
          همه موفق
        </button>
        <button type="button" className="chip" onClick={() => setSucceeded("0")}>
          هیچ‌کدام
        </button>
      </div>
      {valid ? (
        <Details
          items={[
            ["برداشت", toman(captured)],
            ["بازگشت به کیف پول", toman(BigInt(order.amounts.reserved) - captured)],
          ]}
        />
      ) : null}
    </ConfirmSheet>
  );
}

const refundReasons = ["انجام نشدن سفارش", "درخواست مشتری", "خطا در ثبت نتیجه"];

function RefundSheet({ order, open, onClose }: { readonly order: OrderDetail; readonly open: boolean; readonly onClose: () => void }) {
  const action = useAction();
  const [reason, setReason] = useState("");
  return (
    <ConfirmSheet
      open={open}
      onClose={onClose}
      title="بازگشت وجه"
      text={`${toman(order.amounts.captured)} به کیف پول مشتری برمی‌گردد. این کار فقط یک بار انجام می‌شود.`}
      confirm="بازگشت وجه"
      busy={action.busy}
      onConfirm={() => {
        if (reason.trim().length === 0) {
          return;
        }
        void action.run(() => post(`/api/v1/orders/${order.id}/refund`, { reason: reason.trim() }, readMutation), {
          success: "وجه به کیف پول برگشت",
          then: onClose,
        });
      }}
    >
      <div className="chips chips-tight">
        {refundReasons.map((preset) => (
          <button type="button" key={preset} className="chip" aria-pressed={reason === preset} onClick={() => setReason(preset)}>
            {preset}
          </button>
        ))}
      </div>
      <TextArea label="دلیل" rows={2} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
    </ConfirmSheet>
  );
}

