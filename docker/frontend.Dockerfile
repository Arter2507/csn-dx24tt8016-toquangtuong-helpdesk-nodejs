FROM node:26.13.0-bookworm-slim AS app-build
RUN npm install --global pnpm@12.8.1 \
    && mkdir -p /app \
    && chown node:node /app

WORKDIR /app
USER node
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY --chown=node:node . .
RUN chmod -R u+rwX src public

FROM app-build AS compiled
RUN pnpm build

FROM app-build AS development
LABEL org.opencontainers.image.title="Trạm Hỗ Trợ"
RUN mkdir -p .angular/cache
EXPOSE 4200
CMD ["node", "scripts/serve-docker.mjs"]

FROM nginx:stable-alpine AS production
LABEL org.opencontainers.image.title="Trạm Hỗ Trợ"
COPY --from=compiled /app/dist/frontend/browser/ /usr/share/nginx/html/
