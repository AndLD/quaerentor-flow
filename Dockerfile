# The image of the news-bot process (task 6.1): build in one stage, run the compiled process in another as the non-root user `node`.
# Build from the repository root: podman build -t news-bot . (or docker build); the base image is named in full, so Podman needs no registry search

FROM docker.io/library/node:22-slim AS build
WORKDIR /app
# The dependency manifests first, so a change of the sources does not reinstall them; --ignore-scripts skips the git hook setup of the root
COPY package.json package-lock.json ./
COPY packages/bot/package.json packages/bot/
RUN npm ci --ignore-scripts --workspace packages/bot --include-workspace-root
COPY packages/bot/tsconfig.json packages/bot/tsconfig.build.json packages/bot/
COPY packages/bot/src packages/bot/src
RUN npm run build -w packages/bot

FROM docker.io/library/node:22-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/bot/package.json packages/bot/
RUN npm ci --omit=dev --ignore-scripts --workspace packages/bot && npm cache clean --force
COPY --from=build /app/packages/bot/dist packages/bot/dist
# The owner-edited files; mount the owner's folder over it to change them without a new image
COPY packages/bot/config packages/bot/config

USER node
WORKDIR /app/packages/bot
# The configuration comes from the environment (.env.example lists every value); the process stops cleanly on SIGTERM
CMD ["node", "dist/main.js"]
