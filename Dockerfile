FROM node:24-alpine AS packages
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
LABEL org.opencontainers.image.title="Slash-Links" \
      org.opencontainers.image.description="Self-hosted short links such as go/photos for your own network." \
      org.opencontainers.image.source="https://github.com/DeepDaddyTTV/Slash-Links" \
      org.opencontainers.image.licenses="MIT"
COPY --from=packages /app/node_modules ./node_modules
COPY package.json LICENSE ./
COPY src ./src
COPY web ./web
COPY mcp ./mcp
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 8787}/healthz`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/main.mjs"]
