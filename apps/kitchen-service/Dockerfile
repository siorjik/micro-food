ARG NODE_IMAGE=node:24-bookworm-slim

FROM ${NODE_IMAGE} AS build

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV CI=true

WORKDIR /workspace

RUN corepack enable

COPY . .

RUN pnpm install --frozen-lockfile
RUN pnpm -r build

FROM build AS deployments

RUN pnpm --filter @food/api-gateway deploy --prod --legacy /runtime/api-gateway && \
  pnpm --filter @food/auth-service deploy --prod --legacy /runtime/auth-service && \
  pnpm --filter @food/catalog-service deploy --prod --legacy /runtime/catalog-service && \
  pnpm --filter @food/order-service deploy --prod --legacy /runtime/order-service && \
  pnpm --filter @food/payment-service deploy --prod --legacy /runtime/payment-service && \
  pnpm --filter @food/kitchen-service deploy --prod --legacy /runtime/kitchen-service

FROM ${NODE_IMAGE} AS runtime

ENV NODE_ENV=production

WORKDIR /app

COPY --from=deployments --chown=node:node /runtime/kitchen-service ./
COPY --from=build --chown=node:node /workspace/packages /workspace/packages

RUN ln -s /app/node_modules /workspace/node_modules

USER node

CMD ["node", "dist/main.js"]
