import { accessToken, backendUrl, errorCode, forgetAccess } from "./api";
import { readPulse, type Pulse } from "./resources";

/**
 * Follows the server-sent pulse (unread count, latest notice, queue badges).
 * EventSource cannot send the bearer token, so the stream is read with fetch,
 * and reconnects with backoff when it drops or the page comes back to view.
 */
export function followPulse(onPulse: (pulse: Pulse) => void): () => void {
  let controller: AbortController | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let failures = 0;
  let stopped = false;

  const schedule = () => {
    if (stopped || retryTimer !== null || document.visibilityState === "hidden") {
      return;
    }
    const delay = Math.min(30_000, 2000 * 2 ** Math.min(failures, 4));
    failures += 1;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void connect();
    }, delay);
  };

  const connect = async () => {
    if (stopped || controller !== null) {
      return;
    }
    const current = new AbortController();
    controller = current;
    try {
      const token = await accessToken();
      const response = await fetch(`${backendUrl()}/api/v1/notifications/stream`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
        cache: "no-store",
        signal: current.signal,
      });
      if (response.status === 401) {
        forgetAccess();
        throw new Error("access_expired");
      }
      if (!response.ok || response.body === null) {
        throw new Error("stream_failed");
      }
      await readEvents(response.body, current.signal, (pulse) => {
        failures = 0;
        onPulse(pulse);
      });
    } catch (error) {
      if (current.signal.aborted || errorCode(error) === "aborted") {
        return;
      }
    } finally {
      if (controller === current) {
        controller = null;
      }
    }
    // The server ends the stream every few minutes so the token is checked again.
    schedule();
  };

  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      controller?.abort();
      controller = null;
      return;
    }
    failures = 0;
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    void connect();
  };

  document.addEventListener("visibilitychange", onVisibility);
  void connect();

  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", onVisibility);
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
    }
    controller?.abort();
  };
}

async function readEvents(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  onPulse: (pulse: Pulse) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (!signal.aborted) {
      const chunk = await reader.read();
      if (chunk.done) {
        return;
      }
      buffer += decoder.decode(chunk.value, { stream: true }).replace(/\r\n/g, "\n");
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const pulse = parseBlock(block);
        if (pulse !== null) {
          onPulse(pulse);
        }
        boundary = buffer.indexOf("\n\n");
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function parseBlock(block: string): Pulse | null {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) {
      event = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      data.push(line.slice(5).trimStart());
    }
  }
  if (event !== "pulse" || data.length === 0) {
    return null;
  }
  try {
    return readPulse(JSON.parse(data.join("\n")));
  } catch {
    return null;
  }
}
