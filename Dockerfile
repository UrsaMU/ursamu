FROM denoland/deno:2.3.1

WORKDIR /app

# Copy dependency manifests first for layer caching
COPY deno.json ./

# Pre-cache dependencies
RUN deno cache packages/mush/src/main.ts || true

# Copy remaining source files
COPY . .

# Cache with full source available
RUN deno cache --unstable-kv packages/mush/src/main.ts

# Expose ports: 4201 (Telnet), 4202 (WebSocket), 4203 (HTTP API)
EXPOSE 4201
EXPOSE 4202
EXPOSE 4203

CMD ["deno", "run", "--allow-all", "--unstable-detect-cjs", "--unstable-kv", "./packages/mush/src/main.ts"]
