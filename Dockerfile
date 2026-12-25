FROM node:22-alpine AS base

# Install dependencies only when needed
FROM base AS deps
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci

# Rebuild the source code only when needed
FROM base AS builder
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Generate Prisma Client
RUN npx prisma generate

ARG NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID
ARG NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID
ARG NEXT_PUBLIC_MERCADOPAGO_PROD_PUBLIC_KEY
ARG NEXT_PUBLIC_MERCADOPAGO_QA_PUBLIC_KEY
ARG NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_ABACATEPAY_ENV
RUN npm run build

# Prisma CLI with its own dependencies, used only to apply migrations
FROM base AS migrate
RUN apk add --no-cache openssl
WORKDIR /migrate
COPY package.json ./app-package.json
RUN npm init -y >/dev/null \
    && npm install --no-audit --no-fund "prisma@$(node -p "require('./app-package.json').dependencies.prisma")"
COPY prisma.config.ts ./
COPY prisma ./prisma

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

RUN apk add --no-cache openssl

ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

COPY --from=migrate /migrate ./migrate

# Entrypoint: runs migrations before starting server
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Runs: prisma migrate deploy → node server.js
ENTRYPOINT ["./docker-entrypoint.sh"]
