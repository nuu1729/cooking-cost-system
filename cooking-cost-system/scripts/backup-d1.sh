#!/usr/bin/env bash
# 本番 D1 を書き出し、復元できることを確かめてから暗号化する。
# 使い方と復元の手順: docs/開発手順書/バックアップと復元手順.md
#
#   BACKUP_CERT="$(cat backup-cert.pem)" ./scripts/backup-d1.sh [出力先]
set -euo pipefail
umask 077

OUT_DIR=${1:-backups}
if [ -z "${BACKUP_CERT:-}" ]; then
    echo "BACKUP_CERT（暗号化に使う証明書）が設定されていません" >&2
    exit 1
fi

mkdir -p "$OUT_DIR"
OUT_DIR=$(cd "$OUT_DIR" && pwd)
SCRIPTS=$(cd "$(dirname "$0")" && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

cd "$SCRIPTS/../backend"
# wrangler は、認証なしで開けるダウンロード URL を表示する。
# 公開リポジトリでは Actions のログを誰でも読めるため、出力をそのまま流さない。
if ! CI=true npx --yes wrangler@4.177.0 d1 export DB_PROD --remote --output "$WORK/backup.sql" \
        </dev/null >"$WORK/log" 2>&1; then
    echo "D1 の書き出しに失敗しました" >&2
    grep -v 'http' "$WORK/log" >&2 || true
    exit 1
fi

python3 "$SCRIPTS/backup_sql.py" check "$WORK/backup.sql"

printf '%s\n' "$BACKUP_CERT" >"$WORK/cert.pem"
FILE="$OUT_DIR/d1-prod-$(date -u +%Y%m%dT%H%M%SZ).sql.gz.cms"
gzip "$WORK/backup.sql"
openssl cms -encrypt -binary -aes-256-cbc -outform DER \
    -in "$WORK/backup.sql.gz" -out "$FILE" "$WORK/cert.pem"
echo "バックアップを保存しました: $(basename "$FILE")"
