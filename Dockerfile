# Multi-stage build for Krikbuzz Live (React Vite SPA + Express/WS server)
FROM node:24-alpine AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig.json tsconfig.backend.json ./
COPY shared ./shared
COPY frontend ./frontend
COPY backend ./backend

RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
RUN mkdir -p /app/data

EXPOSE 3000
CMD ["node", "dist/backend/backend/src/index.js"]
