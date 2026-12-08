const targets = [
  ["backend", "http://127.0.0.1:4000/health"],
  ["workers", "http://127.0.0.1:4001/health"],
  ["bot", "http://127.0.0.1:4002/health"],
  ["mini-app", "http://127.0.0.1:3000/api/health"],
];

let failed = false;

for (const [name, url] of targets) {
  try {
    const response = await fetch(url);
    const body = await response.json();
    const ok = response.status === 200 && body.status === "ok";
    console.log(`${ok ? "ok" : "fail"} ${name} ${response.status} ${body.status ?? ""}`);
    if (!ok) {
      failed = true;
    }
  } catch (error) {
    failed = true;
    const message = error instanceof Error ? error.message : "request failed";
    console.log(`fail ${name} ${message}`);
  }
}

if (failed) {
  process.exit(1);
}
