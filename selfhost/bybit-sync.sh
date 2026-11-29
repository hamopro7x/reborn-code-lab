#!/usr/bin/env bash
# مزامنة Bybit من سيرفرك بدون Docker (بديل خدمة bybit-cron)
# حلقة دائمة؛ لا تستخدم cron كل خمس دقائق. احتفظ بخدمة التشغيل الحالية والسر الحالي.
# --once لطلب تشخيصي واحد فقط؛ التشغيل الافتراضي يستمر كل 3–5 ثوانٍ.
set -euo pipefail

APP_URL="${APP_URL:-http://127.0.0.1:3000}"
HOOK_SECRET="${SYNC_HOOK_SECRET:-}"
TIMEOUT="${SYNC_TIMEOUT_SECONDS:-120}"
LOCK_FILE="${SYNC_LOCK_FILE:-/tmp/bybit-sync.lock}"

if [ -z "$HOOK_SECRET" ]; then
  echo "FATAL: existing SYNC_HOOK_SECRET runtime configuration is required" >&2
  exit 1
fi

# قفل يمنع تشغيل أكثر من نسخة في نفس الوقت لو تأخرت دورة
if command -v flock >/dev/null 2>&1 && [ "${SYNC_LOCKED:-0}" != "1" ]; then
  export SYNC_LOCKED=1
  exec flock -n "$LOCK_FILE" "$0" "$@"
fi

if [ "${1:-}" != "--once" ]; then
  export SYNC_URL="$APP_URL/api/public/hooks/bybit-ledger-sync"
  export SYNC_TIMEOUT_SECONDS="$TIMEOUT"
  exec sh "$(dirname "$0")/sync-loop.sh"
fi

code=$(curl -sS -o /tmp/bybit-sync-out -w '%{http_code}' \
  --max-time "$TIMEOUT" \
  -X POST \
  -H "Content-Type: application/json" \
  -H "x-sync-secret: $HOOK_SECRET" \
  -d '{}' \
  "$APP_URL/api/public/hooks/bybit-ledger-sync" || echo 000)

echo "[$(date -u +%FT%TZ)] bybit sync http=$code"
case "$code" in
  2*) exit 0 ;;
  *) exit 1 ;;
esac
