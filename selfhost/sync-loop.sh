#!/bin/sh
# حلقة مزامنة Bybit داخل حاوية الكرون (تُستخدم من docker-compose.yml)
# - السر يأتي من environment فقط (SYNC_HOOK_SECRET)، ولا يوجد أي مفتاح داخل الكود
# - لا تكرار: السيرفر نفسه يستخدم single-flight lease في bybit_sync_state
# - لا فقدان معاملات: كل محاولة فاشلة تُعاد بـbackoff قصير قبل الدورة التالية
set -eu

SYNC_URL="${SYNC_URL:-http://app:3000/api/public/hooks/bybit-ledger-sync}"
SYNC_INTERVAL_SECONDS="${SYNC_INTERVAL_SECONDS:-60}"
SYNC_TIMEOUT_SECONDS="${SYNC_TIMEOUT_SECONDS:-120}"
SYNC_HOOK_SECRET="${SYNC_HOOK_SECRET:-}"

# This script also runs mail. Only card polling is clamped; mail keeps its existing cadence.
BYBIT_FAST=0
case "$SYNC_URL" in
  */hooks/bybit-ledger-sync)
    BYBIT_FAST=1
    case "$SYNC_INTERVAL_SECONDS" in ''|*[!0-9]*) SYNC_INTERVAL_SECONDS=5 ;; esac
    if [ "$SYNC_INTERVAL_SECONDS" -lt 3 ]; then SYNC_INTERVAL_SECONDS=3; fi
    if [ "$SYNC_INTERVAL_SECONDS" -gt 5 ]; then SYNC_INTERVAL_SECONDS=5; fi
    case "$SYNC_TIMEOUT_SECONDS" in ''|*[!0-9]*) SYNC_TIMEOUT_SECONDS=120 ;; esac
    if [ "$SYNC_TIMEOUT_SECONDS" -lt 30 ]; then SYNC_TIMEOUT_SECONDS=30; fi
    if [ "$SYNC_TIMEOUT_SECONDS" -gt 120 ]; then SYNC_TIMEOUT_SECONDS=120; fi
    ;;
esac

if [ -z "$SYNC_HOOK_SECRET" ]; then
  echo "FATAL: existing SYNC_HOOK_SECRET runtime configuration is required"
  exit 1
fi

log() { echo "[$(date -u +%FT%TZ)] $*"; }

run_once() {
  code=$(curl -s -o /tmp/sync-out -w '%{http_code}' \
    --max-time "$SYNC_TIMEOUT_SECONDS" \
    -X POST \
    -H 'Content-Type: application/json' \
    -H "x-sync-secret: $SYNC_HOOK_SECRET" \
    -d '{}' \
    "$SYNC_URL" || echo 000)
  # Provider/DB response bodies may contain sensitive diagnostics; never put them in logs.
  log "sync http=$code"
  case "$code" in
    2*) return 0 ;;
    401|403) log "unauthorized: SYNC_HOOK_SECRET لا يطابق السر على التطبيق"; return 1 ;;
    *) return 1 ;;
  esac
}

log "starting bybit sync loop interval=${SYNC_INTERVAL_SECONDS}s url=$SYNC_URL"

while true; do
  if [ "$BYBIT_FAST" = 1 ]; then
    started=$(date +%s)
    failures="${failures:-0}"
    if run_once; then failures=0; else failures=$((failures + 1)); fi
    delay="$SYNC_INTERVAL_SECONDS"
    n=0
    while [ "$n" -lt "$failures" ] && [ "$delay" -lt 30 ]; do delay=$((delay * 2)); n=$((n + 1)); done
    if [ "$delay" -gt 30 ]; then delay=30; fi
    delay=$((delay - $(date +%s) + started))
    if [ "$delay" -lt 1 ]; then delay=1; fi
    sleep "$delay"
    continue
  fi
  attempt=1
  while [ "$attempt" -le 3 ]; do
    if run_once; then break; fi
    if [ "$attempt" -lt 3 ]; then
      backoff=$((attempt * 15))
      log "retry $attempt failed, sleeping ${backoff}s"
      sleep "$backoff"
    fi
    attempt=$((attempt + 1))
  done
  sleep "$SYNC_INTERVAL_SECONDS"
done
