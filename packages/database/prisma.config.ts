import { config as loadDotenv } from "dotenv";
import { defineConfig, env } from "prisma/config";
import { fileURLToPath } from "node:url";

loadDotenv({
  path: fileURLToPath(new URL("../../.env", import.meta.url)),
});

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
