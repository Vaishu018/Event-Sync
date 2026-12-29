# --- Build stage: compile TypeScript, generate the Prisma client ---
FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate
RUN npm run build

# --- Runtime stage ---
FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev
# Installs Chromium plus its OS-level dependencies for Session 3's rasterizer.
RUN npx playwright install --with-deps chromium

COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/node_modules/@prisma ./node_modules/@prisma
COPY prisma ./prisma
COPY public ./public
COPY templates ./templates

# Default process is the digest API; docker-compose overrides `command` for
# the scheduler and one-off CLI (rerun/deliver) processes, which share this
# same image — see docker-compose.yml.
EXPOSE 3000
CMD ["node", "dist/api/startServer.js"]
