FROM node:24-alpine
WORKDIR /app
RUN apk add --no-cache libc6-compat
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
COPY . .
ARG NEXT_PUBLIC_BACKEND_URL=http://127.0.0.1:4000
ENV NEXT_PUBLIC_BACKEND_URL=$NEXT_PUBLIC_BACKEND_URL
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @tommember/shared build
RUN pnpm --filter @tommember/ui build
RUN pnpm --filter @tommember/mini-app build
CMD ["pnpm", "--filter", "@tommember/mini-app", "start"]
