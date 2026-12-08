"use client";

import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { digits, grouped, onlyDigits, toPersianDigits } from "../lib/format";
import { messageFor } from "../lib/messages";
import type { RowStatus, Tone } from "../lib/resources";
import { haptic } from "../lib/telegram";
import { useApp } from "./app-context";
import { Icon, type IconName } from "./icons";

type Variant = "primary" | "secondary" | "danger" | "ghost" | "plain";

export function Button({
  variant = "primary",
  size = "md",
  icon,
  busy = false,
  block = true,
  children,
  className,
  onClick,
  disabled,
  ...rest
}: {
  readonly variant?: Variant;
  readonly size?: "md" | "sm";
  readonly icon?: IconName;
  readonly busy?: boolean;
  readonly block?: boolean;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const classes = ["btn", `btn-${variant}`, size === "sm" ? "btn-sm" : "", block ? "" : "btn-inline", className ?? ""]
    .filter((part) => part.length > 0)
    .join(" ");
  return (
    <button
      type="button"
      className={classes}
      disabled={disabled === true || busy}
      aria-busy={busy}
      onClick={(event) => {
        haptic.tap();
        onClick?.(event);
      }}
      {...rest}
    >
      {busy ? <Spinner /> : icon === undefined ? null : <Icon name={icon} size={size === "sm" ? 18 : 20} />}
      {children}
    </button>
  );
}

export function IconButton({
  icon,
  label,
  badge = 0,
  className,
  onClick,
  ...rest
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly badge?: number;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`icon-btn ${className ?? ""}`}
      aria-label={label}
      title={label}
      onClick={(event) => {
        haptic.tap();
        onClick?.(event);
      }}
      {...rest}
    >
      <Icon name={icon} />
      {badge > 0 ? <Badge count={badge} /> : null}
    </button>
  );
}

export function Badge({ count }: { readonly count: number }) {
  return <span className="badge">{count > 99 ? "۹۹+" : digits(count)}</span>;
}

export function Spinner({ size = 18 }: { readonly size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} role="status" aria-label="در حال بارگذاری" />;
}

export function Pill({ status }: { readonly status: RowStatus | null }) {
  if (status === null) {
    return null;
  }
  return (
    <span className="pill" data-tone={status.tone}>
      {status.label}
    </span>
  );
}

export function TonePill({ tone, children }: { readonly tone: Tone; readonly children: ReactNode }) {
  return (
    <span className="pill" data-tone={tone}>
      {children}
    </span>
  );
}

export function Skeleton({ width, height = 14, radius }: { readonly width?: string; readonly height?: number; readonly radius?: number }) {
  return <span className="skeleton" style={{ width: width ?? "100%", height, borderRadius: radius }} aria-hidden="true" />;
}

export function ListSkeleton({ rows = 5 }: { readonly rows?: number }) {
  return (
    <div className="list" aria-busy="true" aria-label="در حال بارگذاری">
      {Array.from({ length: rows }, (_, index) => (
        <div className="row" key={index}>
          <Skeleton width="40px" height={40} radius={12} />
          <div className="row-main stack-xs">
            <Skeleton width={`${55 + ((index * 17) % 30)}%`} />
            <Skeleton width={`${30 + ((index * 23) % 25)}%`} height={11} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly text?: string;
  readonly action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon name={icon} size={30} />
      </span>
      <h3>{title}</h3>
      {text === undefined ? null : <p>{text}</p>}
      {action === undefined ? null : <div className="empty-action">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { readonly error: unknown; readonly onRetry: () => void }) {
  return (
    <EmptyState
      icon="alert"
      title="بارگذاری نشد"
      text={messageFor(error)}
      action={
        <Button variant="secondary" size="sm" block={false} icon="refresh" onClick={onRetry}>
          تلاش دوباره
        </Button>
      }
    />
  );
}

export function SectionTitle({
  children,
  action,
}: {
  readonly children: ReactNode;
  readonly action?: { readonly label: string; readonly run: () => void };
}) {
  return (
    <div className="section-title">
      <h2>{children}</h2>
      {action === undefined ? null : (
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            action.run();
          }}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

export function Card({ children, className }: { readonly children: ReactNode; readonly className?: string }) {
  return <section className={`card ${className ?? ""}`}>{children}</section>;
}

export function Details({ items }: { readonly items: readonly (readonly [string, ReactNode] | null)[] }) {
  return (
    <dl className="details">
      {items.map((item) =>
        item === null ? null : (
          <div className="kv" key={item[0]}>
            <dt>{item[0]}</dt>
            <dd>{item[1]}</dd>
          </div>
        ),
      )}
    </dl>
  );
}

export function Avatar({ name, photo, size = 40 }: { readonly name: string; readonly photo?: string | null; readonly size?: number }) {
  const parts = name.trim().split(/\s+/).filter((part) => part.length > 0);
  const letters = `${parts[0]?.[0] ?? "؟"}${parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : ""}`;
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
      {photo === undefined || photo === null ? letters : <img src={photo} alt="" referrerPolicy="no-referrer" />}
    </span>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  readonly label: string;
  readonly hint?: ReactNode;
  readonly error?: string | null;
  readonly children: ReactNode;
  readonly htmlFor?: string;
}) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {error !== undefined && error !== null ? (
        <span className="field-hint field-error" role="alert">
          {error}
        </span>
      ) : hint === undefined ? null : (
        <span className="field-hint">{hint}</span>
      )}
    </div>
  );
}

export function TextInput({
  label,
  hint,
  error,
  ltr = false,
  ...rest
}: {
  readonly label: string;
  readonly hint?: ReactNode;
  readonly error?: string | null;
  readonly ltr?: boolean;
} & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id}>
      <input
        id={id}
        className={`input ${ltr ? "ltr" : ""}`}
        aria-invalid={error !== undefined && error !== null}
        {...rest}
      />
    </Field>
  );
}

export function TextArea({
  label,
  hint,
  error,
  ltr = false,
  autoGrow = true,
  ...rest
}: {
  readonly label: string;
  readonly hint?: ReactNode;
  readonly error?: string | null;
  readonly ltr?: boolean;
  readonly autoGrow?: boolean;
} & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const value = rest.value;
  useEffect(() => {
    const area = ref.current;
    if (!autoGrow || area === null) {
      return;
    }
    area.style.height = "auto";
    area.style.height = `${Math.min(area.scrollHeight + 2, 320)}px`;
  }, [autoGrow, value]);
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id}>
      <textarea
        id={id}
        ref={ref}
        className={`input ${ltr ? "ltr" : ""}`}
        aria-invalid={error !== undefined && error !== null}
        {...rest}
      />
    </Field>
  );
}

/** A toman amount: any digits typed, shown grouped in Persian digits, kept as ASCII digits. */
export function AmountInput({
  label,
  value,
  onChange,
  hint,
  error,
  presets,
  autoFocus,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly hint?: ReactNode;
  readonly error?: string | null;
  readonly presets?: readonly string[];
  readonly autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id}>
      <div className="amount-input">
        <input
          id={id}
          className="input"
          inputMode="numeric"
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder="۰"
          value={value.length === 0 ? "" : grouped(value)}
          aria-invalid={error !== undefined && error !== null}
          onChange={(event) => onChange(onlyDigits(event.target.value, 12))}
        />
        <span className="amount-unit">تومان</span>
      </div>
      {presets === undefined ? null : (
        <div className="chips chips-tight">
          {presets.map((preset) => (
            <button
              type="button"
              key={preset}
              className="chip"
              aria-pressed={preset === value}
              onClick={() => {
                haptic.select();
                onChange(preset);
              }}
            >
              {grouped(preset)}
            </button>
          ))}
        </div>
      )}
    </Field>
  );
}

export function NumberInput({
  label,
  value,
  onChange,
  hint,
  error,
  max,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly hint?: ReactNode;
  readonly error?: string | null;
  readonly max?: number;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id}>
      <input
        id={id}
        className="input"
        inputMode="numeric"
        autoComplete="off"
        value={toPersianDigits(value)}
        aria-invalid={error !== undefined && error !== null}
        onChange={(event) => {
          const next = onlyDigits(event.target.value, 7);
          onChange(max !== undefined && next.length > 0 && Number(next) > max ? String(max) : next);
        }}
      />
    </Field>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  readonly options: readonly { readonly key: T; readonly label: string }[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          type="button"
          key={option.key}
          aria-pressed={option.key === value}
          onClick={() => {
            if (option.key !== value) {
              haptic.select();
              onChange(option.key);
            }
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Chips({
  options,
  value,
  onChange,
  label,
}: {
  readonly options: readonly { readonly key: string; readonly label: string; readonly badge?: number }[];
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  readonly label: string;
}) {
  if (options.length < 2) {
    return null;
  }
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          type="button"
          key={option.key}
          className="chip"
          aria-pressed={option.key === value}
          onClick={() => {
            if (option.key !== value) {
              haptic.select();
              onChange(option.key);
            }
          }}
        >
          {option.label}
          {option.badge !== undefined && option.badge > 0 ? <span className="chip-count">{digits(option.badge)}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly hint?: string;
}) {
  return (
    <button
      type="button"
      className="toggle-row"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        haptic.select();
        onChange(!checked);
      }}
    >
      <span className="toggle-text">
        <span>{label}</span>
        {hint === undefined ? null : <small>{hint}</small>}
      </span>
      <span className="toggle" aria-hidden="true" />
    </button>
  );
}

export function Progress({ value, max, tone = "positive" }: { readonly value: number; readonly max: number; readonly tone?: Tone }) {
  const percent = max <= 0 ? 0 : Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      <span data-tone={tone} style={{ width: `${percent}%` }} />
    </div>
  );
}

/** A full-height page over the tabs, with Telegram's back button wired to close it. */
export function Page({
  title,
  subtitle,
  actions,
  footer,
  children,
  className,
}: {
  readonly title: string;
  readonly subtitle?: ReactNode;
  readonly actions?: ReactNode;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  const { pop } = useApp();
  return (
    <div className={`page ${className ?? ""}`}>
      <header className="page-header">
        <IconButton icon="back" label="بازگشت" className="page-back" onClick={pop} />
        <div className="page-heading">
          <h1>{title}</h1>
          {subtitle === undefined ? null : <p>{subtitle}</p>}
        </div>
        {actions === undefined ? null : <div className="page-actions">{actions}</div>}
      </header>
      <div className="page-body">{children}</div>
      {footer === undefined ? null : <footer className="page-footer">{footer}</footer>}
    </div>
  );
}

/** A bottom sheet for short forms and confirmations. */
export function Sheet({
  open,
  onClose,
  title,
  text,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly text?: ReactNode;
  readonly children: ReactNode;
}) {
  const titleId = useId();
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, open]);
  if (!open) {
    return null;
  }
  return (
    <div
      className="sheet-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <span className="sheet-grip" aria-hidden="true" />
        <h2 className="sheet-title" id={titleId}>
          {title}
        </h2>
        {text === undefined ? null : <p className="sheet-text">{text}</p>}
        <div className="stack">{children}</div>
      </div>
    </div>
  );
}

/** Two-button confirmation, optionally asking for a reason. */
export function ConfirmSheet({
  open,
  onClose,
  title,
  text,
  confirm,
  tone = "primary",
  busy,
  onConfirm,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly text?: ReactNode;
  readonly confirm: string;
  readonly tone?: "primary" | "danger";
  readonly busy: boolean;
  readonly onConfirm: () => void;
  readonly children?: ReactNode;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title} text={text}>
      {children}
      <div className="button-row">
        <Button variant="plain" onClick={onClose}>
          انصراف
        </Button>
        <Button variant={tone} busy={busy} onClick={onConfirm}>
          {confirm}
        </Button>
      </div>
    </Sheet>
  );
}

export function MoreButton({ busy, onClick }: { readonly busy: boolean; readonly onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const latest = useRef(onClick);
  useEffect(() => {
    latest.current = onClick;
  });
  useEffect(() => {
    const target = ref.current;
    if (target === null || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          latest.current();
        }
      },
      { rootMargin: "240px" },
    );
    observer.observe(target);
    return () => {
      observer.disconnect();
    };
  }, []);
  return (
    <button type="button" ref={ref} className="more-button" onClick={onClick} disabled={busy}>
      {busy ? <Spinner /> : "نمایش بیشتر"}
    </button>
  );
}
