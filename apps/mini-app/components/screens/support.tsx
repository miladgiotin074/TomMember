"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { get, post } from "../../lib/api";
import { useResource } from "../../lib/data";
import { dateTime, relativeTime } from "../../lib/format";
import { readMutation, readThread } from "../../lib/resources";
import { haptic } from "../../lib/telegram";
import { useAction, useApp, useDirty } from "../app-context";
import { Icon } from "../icons";
import { SectionList } from "../rows";
import { Button, ConfirmSheet, ErrorState, IconButton, Page, Pill, Skeleton, Spinner, TextArea, TextInput } from "../ui";

export function TicketsTab() {
  const { staff, push } = useApp();
  const [filter, setFilter] = useState<string | null>(null);
  return (
    <SectionList
      section="tickets"
      filter={filter}
      onFilter={setFilter}
      emptyAction={
        staff ? undefined : (
          <Button icon="plus" size="sm" block={false} onClick={() => push({ kind: "ticketNew" })}>
            شروع گفتگو
          </Button>
        )
      }
    />
  );
}

const topics = ["مشکل در سفارش", "شارژ کیف پول", "سؤال دربارهٔ خدمت‌ها", "پیشنهاد"];

export function TicketNewPage() {
  const { replace } = useApp();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const action = useAction();
  useDirty(body.trim().length > 0);
  const canSubmit = subject.trim().length > 0 && body.trim().length > 0;
  return (
    <Page
      title="گفتگوی تازه"
      subtitle="معمولاً در ساعات کاری زود پاسخ می‌دهیم"
      footer={
        <Button
          icon="send"
          busy={action.busy}
          disabled={!canSubmit}
          onClick={() =>
            void action.run(() => post("/api/v1/tickets", { subject: subject.trim(), body: body.trim() }, readMutation), {
              success: "پیام شما ثبت شد",
              then: (result) => {
                setBody("");
                replace({ kind: "ticket", id: result.id });
              },
            })
          }
        >
          ارسال
        </Button>
      }
    >
      <div className="stack">
        <div className="chips chips-wrap">
          {topics.map((topic) => (
            <button
              type="button"
              key={topic}
              className="chip"
              aria-pressed={subject === topic}
              onClick={() => {
                haptic.select();
                setSubject(topic);
              }}
            >
              {topic}
            </button>
          ))}
        </div>
        <TextInput label="موضوع" maxLength={200} value={subject} onChange={(event) => setSubject(event.target.value)} />
        <TextArea
          label="پیام"
          rows={6}
          autoGrow
          maxLength={4000}
          placeholder="مشکل یا سؤال‌تان را بنویسید. اگر دربارهٔ سفارش است، شمارهٔ سفارش را هم بنویسید."
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </div>
    </Page>
  );
}

export function TicketPage({ id }: { readonly id: string }) {
  const { staff, push } = useApp();
  const thread = useResource(`ticket:${id}`, (signal) => get(`/api/v1/tickets/${id}`, readThread, { signal }));
  const [draft, setDraft] = useState("");
  const [closing, setClosing] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const send = useAction();
  const close = useAction();
  useDirty(draft.trim().length > 0);
  const data = thread.data;
  const messageCount = data?.messages.length ?? 0;

  useLayoutEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messageCount]);

  if (data === null) {
    return (
      <Page title="گفتگو">
        {thread.error === null ? (
          <div className="thread">
            <Skeleton height={64} width="70%" radius={18} />
            <Skeleton height={48} width="55%" radius={18} />
            <Skeleton height={80} width="75%" radius={18} />
          </div>
        ) : (
          <ErrorState error={thread.error} onRetry={thread.reload} />
        )}
      </Page>
    );
  }

  const submit = () => {
    const body = draft.trim();
    if (body.length === 0) {
      return;
    }
    void send.run(() => post(`/api/v1/tickets/${id}/messages`, { body }, readMutation), {
      then: () => {
        setDraft("");
        thread.reload();
      },
    });
  };

  return (
    <Page
      title={data.subject}
      subtitle={
        <>
          <Pill status={data.status} />
          {data.customer === null ? null : (
            <button type="button" className="link" onClick={() => push({ kind: "customer", id: data.customer?.id ?? "" })}>
              {data.customer.name}
            </button>
          )}
        </>
      }
      actions={data.can.close ? <IconButton icon="lock" label="بستن گفتگو" onClick={() => setClosing(true)} /> : undefined}
      className="page-chat"
      footer={
        data.can.reply ? (
          <form
            className="composer"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <textarea
              className="input"
              rows={1}
              maxLength={4000}
              placeholder={staff ? "پاسخ به مشتری…" : "پیام…"}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  submit();
                }
              }}
              aria-label="متن پیام"
            />
            <button type="submit" className="send" disabled={send.busy || draft.trim().length === 0} aria-label="ارسال">
              {send.busy ? <Spinner /> : <Icon name="send" className="flip" />}
            </button>
          </form>
        ) : (
          <p className="muted small center">این گفتگو بسته شده است{data.closedAt === null ? "" : ` (${dateTime(data.closedAt)})`}.</p>
        )
      }
    >
      <div className="thread">
        <p className="thread-start">{dateTime(data.createdAt)}</p>
        {data.messages.map((message) => (
          <div key={message.id} className={`bubble ${message.mine ? "bubble-mine" : ""} ${message.fromStaff && !message.mine ? "bubble-staff" : ""}`}>
            {message.mine ? null : <span className="bubble-author">{message.author}</span>}
            <span className="bubble-body">{message.body}</span>
            <span className="bubble-meta">{relativeTime(message.time)}</span>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <ConfirmSheet
        open={closing}
        onClose={() => setClosing(false)}
        title="بستن گفتگو"
        text={staff ? "مشتری از بسته شدن گفتگو باخبر می‌شود. برای سؤال تازه می‌تواند گفتگوی دیگری باز کند." : "اگر مشکل حل شده، گفتگو را ببندید. هر وقت لازم شد گفتگوی تازه‌ای باز کنید."}
        confirm="بستن گفتگو"
        busy={close.busy}
        onConfirm={() =>
          void close.run(() => post(`/api/v1/tickets/${id}/close`, {}, readMutation), {
            success: "گفتگو بسته شد",
            then: () => setClosing(false),
          })
        }
      />
    </Page>
  );
}
