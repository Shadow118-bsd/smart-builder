# syntax=docker/dockerfile:1.7

FROM node:22-alpine3.21 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci && npx prisma generate

FROM deps AS builder
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && \
    npx tsup prisma/seed.ts --format esm --out-dir dist-seed --external @prisma/client --external dotenv

FROM node:22-alpine3.21 AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=deps /app/node_modules/.prisma ./node_modules/.prisma

FROM builder AS migrator
USER node
CMD ["sh", "-c", "npx prisma db push --skip-generate && node dist-seed/seed.js"]

FROM node:22-alpine3.21 AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN apk upgrade --no-cache && \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
           /usr/local/lib/node_modules/corepack /usr/local/bin/corepack \
           /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg
COPY --chown=node:node package.json ./
COPY --chown=node:node --from=prod-deps /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/dist ./dist
COPY --chown=node:node prisma ./prisma

USER node
EXPOSE 3001

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/main.js"]
