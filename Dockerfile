# 1) Front Angular
FROM node:24-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npx ng build

# 2) Servidor TypeScript
FROM node:24-alpine AS server
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY server/src ./server/src
RUN npm run build

# 3) Imagem final: só o necessário para rodar
FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=server /src/dist ./dist
COPY server/migrations ./migrations
COPY --from=web /web/dist/web/browser ./public
# usuário "node" da imagem (uid 1000), numérico por causa do runAsNonRoot
USER 1000
EXPOSE 8080
CMD ["node", "dist/index.js"]
