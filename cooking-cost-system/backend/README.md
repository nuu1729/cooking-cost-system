# バックエンド開発ガイド

Python 3.11 + Flask + SQLAlchemy による REST API サーバーです。

---

## ディレクトリ構成

```
backend/
├── api/
│   ├── controllers/           # APIエンドポイント（Flask Blueprint）
│   │   ├── auth.py            # 認証 /api/auth
│   │   ├── ingredients.py     # 食材 /api/ingredients
│   │   ├── preps.py           # 仕込み /api/preps
│   │   ├── dishes.py          # お品 /api/dishes
│   │   ├── stores.py          # 購入先マスタ /api/stores
│   │   ├── genres.py          # ジャンルマスタ /api/genres
│   │   ├── memo.py            # メモ /api/memo
│   │   └── __init__.py        # Blueprint 登録
│   ├── models/                # SQLAlchemy ORM モデル
│   │   ├── item.py            # items テーブル（食材/仕込み/お品）
│   │   ├── store.py           # stores テーブル（購入先マスタ）
│   │   ├── genre.py           # genres テーブル（ジャンルマスタ・共有）
│   │   ├── user.py            # users テーブル
│   │   ├── memo.py            # memos テーブル
│   │   └── __init__.py
│   ├── utils/
│   │   ├── auth.py            # JWT 認証デコレータ（@require_auth）
│   │   ├── response.py        # success() / error() レスポンスヘルパー
│   │   ├── cascade.py         # 原価カスケード再計算
│   │   └── japanese.py        # かな・カナ揺れ検索ユーティリティ
│   └── database.py            # SQLAlchemy db インスタンス
├── app.py                     # Flask アプリケーション エントリポイント
├── config.py                  # 開発環境設定
├── config_staging.py          # ステージング環境設定
├── config_production.py       # 本番環境設定
└── requirements.txt           # パッケージ依存関係
```

---

## セットアップ

先に MySQL のデータベースを用意します（[プロジェクトの README](../README.md#セットアップ) を参照）。

```bash
cp .env.example .env
python -m venv venv
source venv/bin/activate     # Windows: venv\Scripts\activate

pip install -r requirements.txt
python app.py
# → http://localhost:3001/api
```

---

## 主要な設計パターン

### 認証（JWT）

全エンドポイントに `@require_auth` デコレータを付与します。デコレータはリクエストヘッダーの Bearer トークンを検証し、`g.user_id` にユーザーIDをセットします。

```python
@ingredients_bp.route('', methods=['GET'])
@require_auth
def list_ingredients():
    items = Item.query.filter_by(user_id=g.user_id, item_type=1).all()
    ...
```

### データモデル（BOM構造）

食材・仕込み・お品は `items` テーブルに `item_type` で区別して統合管理します。

| item_type | 区分 |
|-----------|------|
| 1 | 食材 |
| 2 | 仕込み品 |
| 3 | お品 |

親子関係は `item_relations` テーブルで管理します（BOM: Bill of Materials）。

### マスタの設計方針

| マスタ | user_id | 備考 |
|--------|---------|------|
| stores（購入先） | あり | ユーザーごとに独立 |
| genres（ジャンル） | なし | 全ユーザー共有 |

### レスポンス形式

```python
# 成功
return success(data, status=200)       # {"success": true, "data": ...}
return success(data, status=201)       # 作成時

# エラー
return error('NOT_FOUND', 'メッセージ', 404)
return error('VALIDATION_ERROR', 'メッセージ')
```

---

## 環境設定

`APP_ENV` の値で設定クラスを切り替えます。値は環境変数から読み込み、ローカルでは `.env` に書きます（[.env.example](.env.example) を参照）。

| `APP_ENV` | 設定ファイル | データベース |
|---|---|---|
| `development` / `test` | `config_development.py` | `DATABASE_URL`（MySQL など） |
| `staging` | `config_staging.py` | `DATABASE_URL_STAGING` |
| `production` | `config_production.py` | Cloudflare D1（`CF_ACCOUNT_ID` / `CF_D1_DATABASE_ID` / `CF_D1_API_TOKEN`） |

本番は Render で動かします。設定する値は [Render デプロイ手順](../docs/開発手順書/Renderデプロイ手順.md) を参照してください。

---

## 原価カスケード

食材の価格・数量を変更すると、それを使用している仕込み品・お品の原価が自動的に再計算されます（`utils/cascade.py`）。

```
食材の単価変更
  → 仕込み品の total_cost 再計算
    → お品の total_cost 再計算
```
