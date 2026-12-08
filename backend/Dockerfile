# syntax=docker/dockerfile:1

# ---- dev: hot reload, source is bind-mounted by docker-compose ----
FROM node:20-alpine AS dev
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY . .
EXPOSE 4000
CMD ["npm", "run", "dev"]

# ---- build: compile TypeScript and copy SQL migrations into dist ----
FROM dev AS build
RUN npm run build

# ---- prod-deps: production dependencies only ----
FROM node:20-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# ---- prod: compiled output, no dev tooling, non-root ----
FROM node:20-alpine AS prod
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
EXPOSE 4000
CMD ["sh", "-c", "node dist/database/migrate.js && node dist/server.js"]
