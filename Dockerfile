# Site (TanStack Start com renderização no servidor) empacotado para rodar em qualquer nuvem,
# como a instância EC2 da AWS Academy. O build gera um servidor Node (preset node-server do Nitro).
#
#   docker build -t gestao-consultas-site --build-arg VITE_API_URL=https://clinica-senai-api.onrender.com/api .
#   docker run -p 80:3000 gestao-consultas-site

FROM oven/bun:1 AS build
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile
COPY . .
# Endereço da API gravado no código do navegador durante o build.
ARG VITE_API_URL=https://clinica-senai-api.onrender.com/api
ENV VITE_API_URL=$VITE_API_URL
ENV NITRO_PRESET=node-server
RUN bun run build

FROM node:22-alpine
WORKDIR /app
ARG VERSAO=dev
ARG GIT_COMMIT=desconhecido
LABEL org.opencontainers.image.source="https://github.com/clinica-consulta/clinica-frontend" \
      org.opencontainers.image.version=$VERSAO \
      org.opencontainers.image.revision=$GIT_COMMIT
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 VERSAO=$VERSAO GIT_COMMIT=$GIT_COMMIT
COPY --from=build --chown=node:node /app/.output ./.output
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/ || exit 1
CMD ["node", ".output/server/index.mjs"]
