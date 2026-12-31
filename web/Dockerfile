# The website as an image. Built by .github/workflows/cd.yml; nothing deploys it yet.
# By hand, from the project folder: docker build --tag dividend-tracker-web --build-context scripts=scripts web
#
# It holds no settings: DIVIDENDS_DATABASE_URL and the rest are given when it starts.

# Stage 1: install every package and build. Thrown away, except what stage 2 copies.
FROM node:22-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# The package list first: Docker reuses the install while these two files stay the same.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN BUILD_STANDALONE=1 npm run build

# Stage 2: the image itself, with only what the running site needs.
FROM node:22-slim
LABEL org.opencontainers.image.source=https://github.com/senorezi/dividend-tracker
WORKDIR /app
# 0.0.0.0: inside a container, 127.0.0.1 can't be reached from outside it.
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/.next/standalone ./
# Next.js leaves the static files out of the standalone folder.
COPY --from=build /app/.next/static ./.next/static
# So the same image can update the tables, then set what the website may do with them.
# "scripts" is the project's scripts/ folder, which is outside web/.
COPY --from=build /app/database ./database
COPY --from=scripts web-grants.sql ./database/
# What k3s runs every morning.
COPY --from=build /app/jobs ./jobs
# Not root. The files above belong to root, so the site can't change its own code.
USER node
EXPOSE 3000
CMD ["node", "server.js"]
