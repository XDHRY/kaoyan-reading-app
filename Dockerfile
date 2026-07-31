# ── 构建阶段：安装依赖并产出 dist/ ─────────────────────────────
FROM node:20-slim AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ── 运行阶段：仅保留生产依赖与构建产物 ──────────────────────────
FROM node:20-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=builder /app/dist ./dist
# 首次启动自举所需：建表迁移 SQL + 真题语料
COPY db/migrations ./db/migrations
COPY db/final_corpus.json ./db/final_corpus.json
EXPOSE 3000
CMD ["node", "dist/boot.js"]
