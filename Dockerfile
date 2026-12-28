# One-release bridge for open #34 tabs during the notice update.
ARG PREVIOUS_UI=asia-east1-docker.pkg.dev/jenfu-platform-prod/grease-trap-release/app@sha256:3e952011fdd691c4eddf53b0d7563a58a6bc6886c8fb1d18330eb98a3812161f

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN VITE_APP_MODE=platform npm run build:platform && npm prune --omit=dev --no-audit --no-fund

# A brand-new site with no previous assets can use the build stage.
FROM ${PREVIOUS_UI} AS prior_ui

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
