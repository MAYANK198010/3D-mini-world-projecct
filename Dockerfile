FROM node:22-slim

WORKDIR /app

# Install dependencies reproducibly (include dev so esbuild compiles server.ts)
COPY package.json package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund

# Copy headless multiplayer backend and shared simulation modules only
COPY server.ts tsconfig.json ./
COPY server ./server
COPY scripts/start-server.mjs ./scripts/start-server.mjs
COPY src/shared ./src/shared

# Compile lean ESM production bundle (zero tsx/TypeScript overhead at runtime)
RUN npm run build:server

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
ENV DISABLE_VITE_MIDDLEWARE=true
ENV MAX_GLOBAL_CONNECTIONS=8
ENV MAX_ROOMS=2
ENV DEFAULT_ROOM_MAX_PLAYERS=4
ENV HARD_ROOM_MAX_PLAYERS=4

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

USER node

CMD ["npm", "run", "start:server"]
