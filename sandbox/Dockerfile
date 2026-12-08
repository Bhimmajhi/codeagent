FROM node:20-bookworm-slim

# Tools the AI can use: shell, git, python, build tools, DB clients, and Chromium for browser testing.
RUN apt-get update && apt-get install -y --no-install-recommends \
      bash git curl wget ca-certificates jq unzip zip \
      python3 python3-pip python3-venv build-essential \
      sqlite3 postgresql-client redis-tools \
    && rm -rf /var/lib/apt/lists/*

ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npm install -g playwright@1.47.2 \
    && npx playwright install --with-deps chromium \
    && rm -rf /root/.npm
ENV NODE_PATH=/usr/local/lib/node_modules

RUN useradd -m -u 10001 sbx && mkdir -p /data && chown sbx /data
WORKDIR /app
COPY server.js ./
USER sbx
ENV WS_ROOT=/data PORT=8787
EXPOSE 8787
# Set SANDBOX_TOKEN at run time (16+ random characters). Limit resources, e.g.:
#   docker run -p 8787:8787 -e SANDBOX_TOKEN=... -v codeagent-data:/data \
#     --memory 2g --cpus 2 --pids-limit 512 <image>
CMD ["node", "server.js"]
