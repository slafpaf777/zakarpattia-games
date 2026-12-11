#!/usr/bin/env bash
# (Re)start the game server on :8812 and make sure its public tunnel (runlocal.eu keeper) is running.
# Idempotent — safe after a crash/reboot. Prints the public launch URL.
set -u
DIR=/workspace/zakarpattia-runner
PORT=${PORT:-8812}
CFLOG=/tmp/cf-zakarpattia.log
cd "$DIR"
if [ -f server.pid ] && kill -0 "$(cat server.pid)" 2>/dev/null; then kill "$(cat server.pid)"; sleep 0.5; fi
PORT=$PORT nohup node "$DIR/server/server.js" >> "$DIR/server.log" 2>&1 &
echo $! > server.pid
for i in $(seq 1 20); do curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1 && break; sleep 0.25; done
curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null && echo "server OK (pid $(cat server.pid), port $PORT)" || { echo "server FAILED, see $DIR/server.log"; exit 1; }
# Public HTTPS tunnel: runlocal.eu via tunnel/keeper.mjs (Cloudflare quick tunnels need outbound :7844, blocked here).
# The keeper restarts the client on exit / failed public health checks and writes the live URL to PUBLIC_URL.txt.
if [ "${1:-}" = "--new-tunnel" ] && [ -f keeper.pid ]; then kill "$(cat keeper.pid)" 2>/dev/null; rm -f keeper.pid; sleep 1; fi
if [ -f keeper.pid ] && kill -0 "$(cat keeper.pid)" 2>/dev/null; then
  echo "tunnel already running: $(cat PUBLIC_URL.txt 2>/dev/null)"
else
  [ -x tunnel/node_modules/.bin/runlocal ] || (cd tunnel && npm install --no-audit --no-fund >/dev/null 2>&1)
  OLD=$(cat PUBLIC_URL.txt 2>/dev/null)
  PORT=$PORT nohup node "$DIR/tunnel/keeper.mjs" >> "$DIR/tunnel/keeper.log" 2>&1 &
  echo $! > keeper.pid
  for i in $(seq 1 60); do NEW=$(cat PUBLIC_URL.txt 2>/dev/null); [ -n "$NEW" ] && [ "$NEW" != "$OLD" ] && break; sleep 0.5; done
  echo "NEW tunnel: $(cat PUBLIC_URL.txt 2>/dev/null)"
fi
