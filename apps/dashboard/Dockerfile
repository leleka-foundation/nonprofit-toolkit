FROM oven/bun:1 AS builder
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/dashboard/package.json apps/dashboard/
COPY apps/mcp/package.json apps/mcp/
COPY apps/runner/package.json apps/runner/
COPY apps/slack-bot/package.json apps/slack-bot/
COPY packages/bq/package.json packages/bq/
COPY packages/connectors/package.json packages/connectors/
COPY packages/dashboard/package.json packages/dashboard/
COPY packages/letter/package.json packages/letter/
COPY packages/types/package.json packages/types/
RUN bun install --frozen-lockfile
COPY packages/ packages/
COPY apps/dashboard/ apps/dashboard/
# Server bundle, then the page script and styles it serves from web-dist/.
RUN bun build apps/dashboard/src/main.ts --outdir dist --target bun \
    --external @google-cloud/bigquery --external google-auth-library \
    --external express \
 && bun build apps/dashboard/web/main.ts --outdir web-dist --target browser \
    --minify --entry-naming app.js \
 && cp apps/dashboard/web/styles.css web-dist/app.css

FROM oven/bun:1
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/web-dist ./web-dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./
ENV NODE_ENV=production
EXPOSE 8080
CMD ["bun", "dist/main.js"]
