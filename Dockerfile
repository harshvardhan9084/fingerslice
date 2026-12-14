# fingerslice — production image
#
# All visitor data lives in one SQLite file (FINGERSLICE_DB_PATH). On boot the
# container runs `prisma db push` so the schema is created in place on the
# mounted volume — no migration step, works on first run and every restart.
#
# Build:  docker build -t fingerslice .
# Run:    docker run -d -p 3000:3000 \
#           -v fingerslice-data:/data \
#           -e FINGERSLICE_IP_SALT=<long-random-string> \
#           fingerslice

FROM node:22-bookworm-slim AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# db push creates the default dev.db that build-time prerendering may open;
# prisma generate writes the client that the runner stage copies.
RUN npm run setup && npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    FINGERSLICE_DB_PATH=/data/fingerslice.db

# Full node_modules: the entrypoint needs the prisma CLI for db push on boot.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/src/generated ./src/generated
COPY --from=build /app/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=build /app/prisma.config.ts ./prisma.config.ts
COPY --from=build /app/next.config.ts ./next.config.ts
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/public ./public

# Persist visitor data: everything lands in /data (mount a volume here).
VOLUME ["/data"]

# First boot (and every boot): create the schema in the volume file, then serve.
CMD ["sh", "-c", "npx prisma db push --skip-generate && exec npm start"]
