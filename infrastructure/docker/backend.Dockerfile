FROM node:24-alpine
WORKDIR /app
RUN apk add --no-cache openssl libc6-compat
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
COPY . .
ENV DATABASE_URL=postgresql://tommember:tommember@postgres:5432/tommember?schema=public
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @tommember/backend... build
CMD ["pnpm", "--filter", "@tommember/backend", "start"]
