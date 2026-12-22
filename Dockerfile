# One-release bridge for open #33 tabs without a lazy-load recovery UI.
FROM asia-east1-docker.pkg.dev/jenfu-platform-prod/grease-trap-release/app@sha256:3437fad3b2f30cca9cb151bd0b90061435e2cb91cfbcdf5f9f1446a9b0fa6e14 AS prior_ui

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN VITE_APP_MODE=platform npm run build:platform && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=prior_ui /app/dist-platform/assets/*.js /app/dist-platform/assets/*.css ./dist-platform/assets/
COPY --from=build /app/dist-platform ./dist-platform
COPY --from=build /app/dist-server ./dist-server
COPY --from=build /app/db/migrations ./db/migrations
USER node
ENTRYPOINT ["node","dist-server/main.js"]
