import type { NextConfig } from "next";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

function rootEnv(name: string): string | undefined {
  try {
    const text = readFileSync(path.join(repoRoot, ".env"), "utf8");
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.length === 0 || trimmed.startsWith("#") || !trimmed.startsWith(`${name}=`)) {
        continue;
      }
      const value = trimmed.slice(name.length + 1).trim();
      return value.length === 0 ? undefined : value;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

if (process.env.NEXT_PUBLIC_BACKEND_URL === undefined) {
  const configured = rootEnv("NEXT_PUBLIC_BACKEND_URL");
  if (configured !== undefined) {
    process.env.NEXT_PUBLIC_BACKEND_URL = configured;
  }
}

// The container serves the app with `next start` (see the mini-app Dockerfile), so the build
// keeps the regular output: "standalone" would make every start log a warning and emit an
// unused server bundle.
const nextConfig: NextConfig = {
  outputFileTracingRoot: repoRoot,
  transpilePackages: ["@tommember/shared", "@tommember/ui"],
  poweredByHeader: false,
  // The dev badge sits in a bottom corner, over a tab of the phone-sized tab bar.
  devIndicators: false,
};

export default nextConfig;
