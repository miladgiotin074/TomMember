import { loadBackendEnv, type BackendEnv } from "@tommember/config";

export const BACKEND_ENV = Symbol("BACKEND_ENV");

export function readBackendEnv(): BackendEnv {
  return loadBackendEnv(process.env);
}
