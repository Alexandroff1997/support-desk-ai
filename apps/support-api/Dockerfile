ARG NODE_VERSION=26.13.0
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /workspace
RUN npm install --global pnpm@12.26.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/support-api/package.json apps/support-api/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN pnpm install --frozen-lockfile
COPY apps/support-api apps/support-api
COPY packages/contracts packages/contracts
RUN pnpm --filter @support-desk/api... run build
RUN pnpm --filter @support-desk/api deploy --legacy --prod /prod

FROM node:${NODE_VERSION}-alpine AS runtime
ENV NODE_ENV=production PORT=3001
WORKDIR /app
COPY --from=build --chown=node:node /prod ./
USER node
EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 CMD node -e "fetch('http://127.0.0.1:3001/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main"]
