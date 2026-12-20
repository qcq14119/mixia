FROM node:24-bookworm AS build
WORKDIR /app
COPY server/package*.json ./server/
RUN npm --prefix server ci --include=dev --no-audit --no-fund
COPY web/package*.json ./web/
RUN npm --prefix web ci --include=dev --no-audit --no-fund
COPY server ./server
COPY web ./web
COPY ico/dt.ico ./ico/dt.ico
RUN npm --prefix server run build && npm --prefix web run build \
    && npm --prefix server prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=7330 DB_PATH=/app/data/accounts.db
RUN mkdir -p /app/data && chown node:node /app/data && chmod 700 /app/data
COPY --from=build /app/server/node_modules ./server/node_modules
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/web/dist ./web/dist
USER node
VOLUME ["/app/data"]
EXPOSE 7330
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node","-e","fetch('http://127.0.0.1:7330/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","server/dist/index.js"]
