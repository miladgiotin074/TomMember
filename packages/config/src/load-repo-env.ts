import { config as loadDotenv } from "dotenv";
import { fileURLToPath } from "node:url";

export function loadRepoEnv(moduleUrl: string): void {
  loadDotenv({
    path: fileURLToPath(new URL("../../../.env", moduleUrl)),
  });
}
