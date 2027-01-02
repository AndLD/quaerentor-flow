# The images of the service (record 0006): one target per deployable, built from the repository root, for example
#   docker build -f deploy/service/Dockerfile --target api .
# Node.js 24 (record 0008); the base image is named in full and by digest, so Podman needs no registry search.

FROM docker.io/library/node:24-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS base
ENV NEXT_TELEMETRY_DISABLED=1
# Prisma picks its engine by the OpenSSL it finds, at install and at run time
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS manifests
COPY package.json package-lock.json ./
COPY packages/kernel/package.json packages/kernel/
COPY packages/contracts/package.json packages/contracts/
COPY packages/modules/package.json packages/modules/
COPY packages/bot/package.json packages/bot/
COPY apps/api/package.json apps/api/
COPY apps/runner/package.json apps/runner/
COPY apps/web/package.json apps/web/

FROM manifests AS build
# The script runs `npm ci --ignore-scripts` and repeats it after a failure of the network (I-51) and while a native package is missing, which
# npm itself does not report (I-50). --ignore-scripts skips the git hook setup of the root; Prisma's engines are then installed by their own scripts
COPY deploy/service/install.mjs deploy/service/
RUN node deploy/service/install.mjs && npm rebuild prisma @prisma/engines
COPY tsconfig.service.json ./
COPY packages/kernel packages/kernel
COPY packages/contracts packages/contracts
COPY packages/modules packages/modules
COPY apps/api apps/api
COPY apps/runner apps/runner
COPY apps/web apps/web
RUN npm run build -w packages/kernel -w packages/contracts -w packages/modules -w apps/api -w apps/runner \
  && NEXT_STANDALONE=1 npm run build -w apps/web

FROM manifests AS backend-dependencies
COPY deploy/service/install.mjs deploy/service/
RUN node deploy/service/install.mjs --omit=dev --workspace apps/api --workspace apps/runner \
  && npm rebuild prisma @prisma/engines \
  && npm cache clean --force

FROM base AS backend
ENV NODE_ENV=production
COPY --from=backend-dependencies /app ./
COPY --from=build /app/packages/kernel/dist packages/kernel/dist
COPY --from=build /app/packages/contracts/dist packages/contracts/dist
COPY --from=build /app/packages/modules/dist packages/modules/dist
# The migrations that the API applies at its start
COPY --from=build /app/packages/modules/prisma packages/modules/prisma
COPY --from=build /app/packages/modules/prisma.config.ts packages/modules/
USER node

# The version of the release, which the reports of errors name (record 0010); set by the workflow Deploy, `unknown` for an image built by hand
FROM backend AS api
ARG APP_VERSION=unknown
ENV APP_VERSION=$APP_VERSION
COPY --from=build /app/apps/api/dist apps/api/dist
CMD ["node", "apps/api/dist/main.js"]

FROM backend AS runner
ARG APP_VERSION=unknown
ENV APP_VERSION=$APP_VERSION
COPY --from=build /app/apps/runner/dist apps/runner/dist
CMD ["node", "apps/runner/dist/main.js"]

FROM base AS web
ARG APP_VERSION=unknown
ENV APP_VERSION=$APP_VERSION
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static apps/web/.next/static
COPY --from=build /app/apps/web/public apps/web/public
# The pictures and videos of the public content, served by a route that asks whether the content is visible (task 14.14): never in `public`
COPY --from=build /app/apps/web/content-media apps/web/content-media
# Next.js keeps the answers it is asked to keep (the words of the landing page, task 14.10) in this folder: the user that runs the server owns it (I-177)
RUN mkdir -p apps/web/.next/cache && chown node:node apps/web/.next/cache
USER node
CMD ["node", "apps/web/server.js"]
