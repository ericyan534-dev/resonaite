# The Resonaite API for Fly.io. The front end and the music library are
# served by the Cloudflare Worker, so this image holds only the server and
# the library manifest the database is seeded from.
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server/src ./src
COPY server/db/schema.sql ./db/schema.sql
COPY client/public/tracks.json ./library/tracks.json
ENV PORT=8080 \
    DATABASE_PATH=/data/resonaite.db \
    GENERATED_DIR=/data/generated \
    LIBRARY_MANIFEST=/app/library/tracks.json
USER node
EXPOSE 8080
CMD ["node", "src/index.js"]
