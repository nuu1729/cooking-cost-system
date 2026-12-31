# 本番 DB マイグレーション手順

本番の DB は Cloudflare D1（SQLite 互換）。スキーマは `backend/d1/migrations/` の連番 SQL で管理し、適用済みかどうかは wrangler が記録する。

## 手順

コマンドは `backend/` で実行する。

```bash
# 1. マイグレーションを作成
npx wrangler d1 migrations create cooking-cost-db-prod add_xxx

# 2. ローカルの D1 で確認
npx wrangler d1 migrations apply cooking-cost-db-staging --local

# 3. ステージングに適用して動作を確認
npx wrangler d1 migrations apply cooking-cost-db-staging --remote

# 4. 本番をバックアップしてから適用（出力ファイルはコミットしない）
npx wrangler d1 export cooking-cost-db-prod --remote --output=../backups/before-migration.sql
npx wrangler d1 migrations apply cooking-cost-db-prod --remote

# 5. 未適用のファイルが残っていないことを確認
npx wrangler d1 migrations list cooking-cost-db-prod --remote
```

- 適用済みのファイルは編集せず、新しい連番のファイルを追加する。
- モデルも同時に変更する。`tests/test_d1_migrations.py` がモデルとの不一致を検出する。
- ローカル開発用の MySQL は `setup.sql` を使う。スキーマを変えるときは両方を更新する。

## 適用する順番

`main` にマージすると API が自動でデプロイされる。新旧どちらのコードでも動く状態を保つため、変更の種類で順番を変える。

| 変更 | 順番 |
|---|---|
| テーブル・カラム・インデックスの追加 | 本番に適用 → マージ |
| カラム・テーブルの削除 | 参照をなくしたコードをマージ → デプロイ完了を確認 → 別の PR で削除を適用 |
| カラム名・型の変更 | 新しいカラムを追加 → データをコピーしてコードを切り替え → 古いカラムを削除 |

SQLite には次の制限がある。

- `NOT NULL` のカラムを追加するときは、`NULL` 以外の `DEFAULT` が必要。
- 既存カラムの型や制約は `ALTER TABLE` で変更できない。新しいカラムを追加するか、テーブルを作り直す。

## 問題が起きたとき

1. コードが原因なら、Render の「Events」から以前のデプロイに戻す（[Render デプロイ手順](Renderデプロイ手順.md#更新とロールバック)）。
2. データを戻す必要があるなら、[バックアップと復元手順](バックアップと復元手順.md)に従う。DB 全体が過去の時点に戻り、それ以降の変更は消える。
