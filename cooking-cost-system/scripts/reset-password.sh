#!/usr/bin/env bash
# パスワードを忘れた利用者に、新しいパスワードを設定する。
# 使い方と注意点: docs/開発手順書/ログインできないときの対応手順.md
#
#   ./scripts/reset-password.sh <登録メールアドレス> [DB_PROD|DB_STAGING]
set -euo pipefail

EMAIL=${1:-}
DB=${2:-DB_PROD}
# SQL に埋め込むため、引用符などを含む値は受け付けない
if ! [[ "$EMAIL" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$ ]]; then
    echo "使い方: $0 <登録メールアドレス> [DB_PROD|DB_STAGING]" >&2
    exit 1
fi
if [ "$DB" != DB_PROD ] && [ "$DB" != DB_STAGING ]; then
    echo "DB は DB_PROD か DB_STAGING を指定してください: $DB" >&2
    exit 1
fi
for tool in htpasswd openssl python3 npx; do
    command -v "$tool" >/dev/null || { echo "$tool が見つかりません" >&2; exit 1; }
done

cd "$(dirname "$0")/../backend"

# SQL を実行し、結果の行を「|」区切りで表示する
query() {
    local out
    if ! out=$(npx --yes wrangler@4.177.0 d1 execute "$DB" --remote --json --command "$1" </dev/null); then
        echo "D1 の操作に失敗しました: $out" >&2
        return 1
    fi
    printf '%s' "$out" | python3 -c '
import json, sys
for row in json.load(sys.stdin)[0]["results"]:
    print("|".join(str(value) for value in row.values()))'
}

ROW=$(query "SELECT id, is_active, email_verified, username FROM users WHERE email = '$EMAIL'")
if [ -z "$ROW" ]; then
    echo "$DB に、このメールアドレスの利用者はいません" >&2
    exit 1
fi
IFS='|' read -r USER_ID IS_ACTIVE EMAIL_VERIFIED USERNAME <<<"$ROW"

echo "対象: $DB / ID $USER_ID / $USERNAME"
[ "$IS_ACTIVE" = 1 ] || echo "注意: このアカウントは無効になっています。再設定してもログインできません"
[ "$EMAIL_VERIFIED" = 1 ] || echo "注意: メールアドレスが未確認です。再設定してもログインできません（手順書の 2 を参照）"
read -r -p "パスワードを再設定しますか？ [y/N] " ANSWER
if [ "$ANSWER" != y ]; then
    echo "中止しました（変更はありません）"
    exit 1
fi

# 読み間違えやすい文字（0 O 1 l I）を除いた 12 文字。アプリの条件（英大小文字と数字）を満たすまで作り直す
while :; do
    PASSWORD=$(openssl rand -base64 96 | LC_ALL=C tr -dc 'A-HJ-NP-Za-km-z2-9')
    PASSWORD=${PASSWORD:0:12}
    [[ ${#PASSWORD} -eq 12 && "$PASSWORD" == *[[:lower:]]* && "$PASSWORD" == *[[:upper:]]* && "$PASSWORD" == *[2-9]* ]] && break
done
# アプリと同じ bcrypt（rounds=12）。$2y$ と $2b$ は同じ方式で、アプリの表記に合わせる
HASH=$(printf '%s' "$PASSWORD" | htpasswd -niBC 12 user | sed -n 's/^user:\$2y\$/$2b$/p')
if [ ${#HASH} -ne 60 ]; then
    echo "パスワードのハッシュを作れませんでした" >&2
    exit 1
fi

UPDATED=$(query "UPDATE users SET password_hash = '$HASH', updated_at = strftime('%Y-%m-%dT%H:%M:%S', 'now') WHERE id = $USER_ID AND email = '$EMAIL' RETURNING id")
if [ "$UPDATED" != "$USER_ID" ]; then
    echo "再設定できませんでした。もう一度実行してください" >&2
    exit 1
fi

echo
echo "新しいパスワード: $PASSWORD"
echo "この画面にしか表示されません。本人に伝え、ログイン後にアカウント画面で変更してもらってください。"
