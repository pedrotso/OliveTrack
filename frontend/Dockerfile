# Production PWA: static files served by Caddy, which also routes /api to the backend.
FROM node:24.22.3-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
COPY shared/package.json ./shared/package.json
RUN npm ci --include=dev --workspace=frontend --workspace=shared --no-audit --no-fund
COPY shared/ ./shared/
COPY frontend/ ./frontend/
RUN npm run build -w shared \
    && npm run build -w frontend

FROM caddy:2.10.2-alpine AS runtime
COPY frontend/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/frontend/dist /srv
USER nobody
EXPOSE 8080
