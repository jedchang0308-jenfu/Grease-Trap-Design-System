# Keep the current production assets for tabs opened before DEV-039.
ARG PREVIOUS_UI=asia-east1-docker.pkg.dev/jenfu-platform-prod/grease-trap-release/app@sha256:bfffe9a6391ecd70d9362cdae59d4cc4859b2ebd3c4206ca7c8c8b71758b74dd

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
