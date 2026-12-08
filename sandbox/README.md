# Code Agent sandbox server

A small HTTP server that lets the Code Agent app run shell commands, npm/pip installs, Python,
git, builds, local servers, database clients and Chromium (Playwright) for the AI.

## Run it

    docker build -t codeagent-sandbox .
    docker run -p 8787:8787 -e SANDBOX_TOKEN="$(openssl rand -hex 24)" \
      -v codeagent-data:/data --memory 2g --cpus 2 --pids-limit 512 codeagent-sandbox

Without Docker (for testing only, no isolation):

    SANDBOX_TOKEN=<16+ chars> WS_ROOT=./workspaces node server.js

Put it behind HTTPS (any host that runs containers: Render, Fly.io, Cloud Run, a VPS with Caddy).
Then in the app: Settings → **Sandbox URL** (https://your-host) and **Sandbox token**.

## Security — read this

- The token is the only login. Use a long random one and keep it private.
- Commands run as a non-root user inside the container. Docker is a good boundary but not a perfect one
  for running untrusted code; for stricter isolation run the container under gVisor or on a separate VM.
- Do not mount host folders or the Docker socket into the container.
- Each session gets its own folder under /data. Commands do not receive the token.
- Output is capped at 200 KB per stream; commands are killed after their timeout (max 300 s).

## API (all POST with JSON, except /health)

| Endpoint | Body | Result |
|---|---|---|
| GET /health | — | `{ok:true}` |
| /sync | `{files:{path:base64}, delete:[path]}` | writes/removes files in the session folder |
| /exec | `{cmd, timeout}` | `{code, timedOut, ms, stdout, stderr}` |
| /read | `{path}` | `{b64, size}` (max 15 MB) |

Headers: `Authorization: Bearer <token>`, `X-Session: <8–64 chars of A-Z a-z 0-9 _ ->`.
