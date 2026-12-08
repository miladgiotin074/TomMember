FROM node:24-alpine
WORKDIR /app
RUN apk add --no-cache libc6-compat
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @tommember/bot... build
CMD ["pnpm", "--filter", "@tommember/bot", "start"]
