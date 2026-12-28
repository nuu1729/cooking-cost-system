# ── base: 依存関係インストールまでの共通ステージ ──────────────────
FROM python:3.11-slim AS base

# .pyc ファイル生成を抑制・stdout/stderr バッファリングを無効化（ログがリアルタイムで出力される）
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# 非 root ユーザーを作成（セキュリティ強化）
RUN groupadd -r appuser && useradd -r -g appuser appuser

WORKDIR /app

# 依存関係を先にコピーしてキャッシュを活用
COPY requirements.txt ./
# requirements.txt は pip-compile (pip-tools) で生成したロックファイル
# 依存関係を更新する場合: python -m piptools compile requirements.in --output-file requirements.txt
# ⚠️ Python 3.11 (本番環境) で再生成すること（異なるバージョンで生成すると解決結果が変わる場合がある）
#    Docker が使える場合: docker compose run --rm backend pip-compile requirements.in
# setuptools: pip-compile は "unsafe" 扱いで requirements.txt から除外するため
# requirements.in でのピン留めが効かない。ここで直接アップグレードする
# （PYSEC-2026-3447 対応。#172 で sqlalchemy-cloudflare-d1 導入に伴い pip-audit が検出）。
RUN pip install --no-cache-dir --upgrade pip "setuptools>=83.0.0" && \
    pip install --no-cache-dir -r requirements.txt

# ── audit: 脆弱性スキャン専用ステージ ──────────────────────────────
# 既知の脆弱性を持つパッケージが含まれていないかビルド時にスキャンする。
# 検出時はビルドを失敗させる（デプロイは #157 のロールバック機構により旧バージョン継続で安全）。
# 誤検知や修正版未リリースで一時的に無視する場合: pip-audit --ignore-vuln <ID> を使う。
# ステージを分離することで pip-audit とその依存パッケージを本番イメージに一切残さない。
# pip-audit 自体もバージョン固定し、監査結果の再現性を確保する
# （更新する場合は `pip index versions pip-audit` で最新版を確認して差し替える）。
FROM base AS audit
RUN pip install --no-cache-dir "pip-audit==2.10.1" && \
    pip-audit --skip-editable && \
    touch /tmp/audit-passed

# ── production: 本番イメージ ───────────────────────────────────────
FROM base AS production

# BuildKit は最終ステージから参照されないステージをスキップするため、
# marker ファイルの COPY で audit ステージの実行（＝監査の通過）を強制する。
# marker は空ファイルで実害がないため /tmp に残置する。
COPY --from=audit /tmp/audit-passed /tmp/audit-passed

# ディレクトリを先に作成（COPY 前に作ることで .dockerignore に logs/uploads が含まれていても
# ホストのファイルで上書きされるリスクを防ぐ）
RUN mkdir -p logs uploads

# アプリケーションコードをコピー（--chown でファイル所有者を直接指定）
COPY --chown=appuser:appuser . .

# COPY 後に所有者を確実に設定（COPY --chown は既存ディレクトリの所有者を変更しないため）
RUN chown appuser:appuser logs uploads

# slim イメージの標準ライブラリには .pyc がなく、そのままでは起動のたびに変換が走る。
# CPU の少ない環境では起動が大幅に遅れるため、ここで作成しておく。
RUN python -m compileall -q /usr/local/lib/python3.11 /app

USER appuser

# 秘密情報は config_production.py が環境変数（または SECRETS_DIR のファイル）から読み込む。
# 待ち受けポートは PORT で指定する（既定 3001）。
CMD ["gunicorn", "--config", "gunicorn.conf.py", "wsgi:app"]
