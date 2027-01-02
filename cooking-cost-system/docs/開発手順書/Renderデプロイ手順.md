# Render デプロイ手順（バックエンド）

| 役割 | サービス | 設定ファイル |
|---|---|---|
| 画面 | Cloudflare Workers（静的配信） | `frontend/wrangler.toml` |
| API | Render 無料枠 | `render.yaml`（リポジトリ直下） |
| データベース | Cloudflare D1 | `backend/wrangler.toml` |

## 無料枠の制限

- 15分アクセスがないと停止し、次のアクセスで起動するまで約1分かかる。その間は画面に案内を表示する。
  起動中は、すぐに 502 が返ることもある。画面は約90秒まで待ってやり直し、登録や保存は起動を確かめてから1回だけ送る（`frontend/src/api/serverWake.ts`）。
- ファイルは再起動やデプロイで消える。アイコンと背景の画像は、縮小したうえで D1 の `user_images` に保存する。

## 初回の設定

### 1. D1 にテーブルを作成する

`backend/` で実行する。

```bash
npx wrangler d1 migrations apply cooking-cost-db-prod --remote
```

### 2. D1 用の API トークンを作成する

Cloudflare の「My Profile → API Tokens → Create Token → Create Custom Token」で、
権限を **Account / D1 / Edit** だけにして作成する。GitHub 用のトークンは使い回さない。

### 3. Render にサービスを作成する

1. Render に GitHub アカウントでログインする。
2. 「New → Blueprint」でこのリポジトリを選ぶ。`render.yaml` が読み込まれる。
3. 次の値を入力する。

| 変数 | 値 |
|---|---|
| `CF_ACCOUNT_ID` | Cloudflare のアカウント ID |
| `CF_D1_API_TOKEN` | 手順2のトークン |
| `CORS_ORIGIN` | 画面の URL（`https://` から。末尾の `/` は付けない） |
| `FRONTEND_URL` | `CORS_ORIGIN` と同じ |
| `RESEND_API_KEY` | Resend の API キー |
| `RESEND_FROM_EMAIL` | 確認メールの送信元アドレス |

`JWT_SECRET` と `SECRET_KEY` は Render が自動で生成する。

Resend の `onboarding@resend.dev` からは、Resend に登録した自分のアドレスにしか送れない。
ほかの人に確認メールを送るには、独自ドメインを Resend に登録し、そのドメインのアドレスを使う。

独自ドメインを使わない場合は、画面で登録したあと、`backend/` で次を実行して確認済みにする
（メールアドレスは本人のものか確かめてから実行する）。

```bash
npx wrangler d1 execute cooking-cost-db-prod --remote \
  --command "UPDATE users SET email_verified = 1 WHERE email = 'user@example.com'"
```

ログインできなくなったときは、[ログインできないときの対応手順](ログインできないときの対応手順.md)を参照する。

### 4. 画面から API に接続する

GitHub の Secrets に `VITE_API_URL` を `https://<Render のサービス名>.onrender.com/api` の形で登録し、
Deploy ワークフローを再実行する。

## 動作確認

- [ ] `https://<サービス名>.onrender.com/health/detailed` が 200 を返し、`database` が `ok` になる
- [ ] 画面で登録・ログインでき、食材 → 仕込み → お品を登録できる
- [ ] 15分以上あけて開くと、起動待ちの案内が出たあとに使える
- [ ] [アクセス元の IP の確認](#アクセス元の-ip-の確認)ができている

### アクセス元の IP の確認

ログイン回数などの制限は IP アドレスごとに数える。`app.py` の `ProxyFix` の `x_for` が中継サーバーの段数と合っていないと、制限が正しく働かない。

1. `https://<サービス名>.onrender.com/cdn-cgi/trace` を開き、`ip=` の値（自分の IP）を控える
2. 同じ回線から、画面で存在しないユーザー名を使ってログインを試す
3. Render の「Logs」で `LOGIN_FAILURE` を検索し、`ip=` が 1 の値と同じことを確かめる

違う場合は、Render が中継の構成を変えた可能性がある。`X-Forwarded-For` の実際の並びを調べ、`x_for` を「自分の IP が後ろから何番目か」に合わせる。

## 更新とロールバック

`main` にマージし、CI が通ると自動でデプロイされる。スキーマの変更がある場合は、
マージする前に D1 へマイグレーションを適用する。
問題があれば、Render の「Events」から以前のデプロイを選んで「Rollback」を押す。
