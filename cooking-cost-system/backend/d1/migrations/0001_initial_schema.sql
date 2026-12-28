-- 初回スキーマ（setup.sql の MySQL DDL を Cloudflare D1 / SQLite 向けに変換）
--
-- MySQL との違いで注意が必要な点:
-- - 日時の DEFAULT は、アプリが保存する ISO 8601（"T" 区切り・UTC）に合わせる。
--   CURRENT_TIMESTAMP は空白区切りのため、混在すると文字列比較がずれる。
-- - ON UPDATE CURRENT_TIMESTAMP はない。updated_at はアプリ側で更新する。
-- - MySQL の照合順序に合わせ、重複判定に使う列は NOCASE で英大文字・小文字を区別しない。
-- - 外部キー制約は常に有効なので、参照先のテーブルから順に作成する。

CREATE TABLE users (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    username       VARCHAR(50)  NOT NULL COLLATE NOCASE,
    email          VARCHAR(255) NOT NULL COLLATE NOCASE,
    password_hash  VARCHAR(255) NOT NULL,
    is_active      INTEGER      NOT NULL DEFAULT 1,
    email_verified INTEGER      NOT NULL DEFAULT 0,
    icon_url       VARCHAR(500),
    home_bg_url    VARCHAR(500),
    created_at     DATETIME     NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now')),
    updated_at     DATETIME     NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now')),
    CONSTRAINT uk_username UNIQUE (username),
    CONSTRAINT uk_email    UNIQUE (email)
);

CREATE TABLE stores (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER      NOT NULL,
    name       VARCHAR(100) NOT NULL,
    created_at DATETIME     NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now')),
    updated_at DATETIME     NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now')),
    CONSTRAINT fk_stores_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX idx_stores_user_id ON stores (user_id);

CREATE TABLE genres (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER     NOT NULL,
    name       VARCHAR(50) NOT NULL COLLATE NOCASE,
    created_at DATETIME    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now')),
    CONSTRAINT uk_user_genre_name UNIQUE (user_id, name),
    CONSTRAINT fk_genres_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX idx_genres_user_id ON genres (user_id);

CREATE TABLE items (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER,
    name          VARCHAR(255)   NOT NULL,
    item_type     INTEGER        NOT NULL, -- 1:食材 2:仕込み品 3:お品
    store         VARCHAR(100)   NOT NULL,
    price         NUMERIC(10, 2) NOT NULL,
    quantity      NUMERIC(10, 2) NOT NULL,
    unit          VARCHAR(20)    NOT NULL,
    unit_price    NUMERIC(10, 4) NOT NULL,
    selling_price NUMERIC(10, 2),
    store_id      INTEGER,
    genre         VARCHAR(50),
    genre_id      INTEGER,
    description   TEXT,
    created_at    DATETIME       NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now')),
    updated_at    DATETIME       NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now')),
    CONSTRAINT fk_items_user_id  FOREIGN KEY (user_id)  REFERENCES users  (id) ON DELETE CASCADE,
    CONSTRAINT fk_items_store_id FOREIGN KEY (store_id) REFERENCES stores (id) ON DELETE SET NULL,
    CONSTRAINT fk_items_genre_id FOREIGN KEY (genre_id) REFERENCES genres (id) ON DELETE SET NULL,
    CONSTRAINT chk_item_type CHECK (item_type IN (1, 2, 3)),
    CONSTRAINT chk_price     CHECK (price >= 0),
    CONSTRAINT chk_quantity  CHECK (quantity > 0)
);
CREATE INDEX idx_items_user_id   ON items (user_id);
CREATE INDEX idx_items_item_type ON items (item_type);
CREATE INDEX idx_items_name      ON items (name);
CREATE INDEX idx_items_type_name ON items (item_type, name);
CREATE INDEX idx_items_store_id  ON items (store_id);
CREATE INDEX idx_items_genre_id  ON items (genre_id);

CREATE TABLE item_relations (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_item_id INTEGER        NOT NULL,
    child_item_id  INTEGER        NOT NULL,
    amount         NUMERIC(10, 2) NOT NULL,
    cost           NUMERIC(10, 2) NOT NULL,
    created_at     DATETIME       NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now')),
    CONSTRAINT uk_parent_child UNIQUE (parent_item_id, child_item_id),
    CONSTRAINT fk_ir_parent FOREIGN KEY (parent_item_id) REFERENCES items (id) ON DELETE CASCADE,
    CONSTRAINT fk_ir_child  FOREIGN KEY (child_item_id)  REFERENCES items (id) ON DELETE RESTRICT
);
CREATE INDEX idx_item_relations_parent ON item_relations (parent_item_id);
CREATE INDEX idx_item_relations_child  ON item_relations (child_item_id);

CREATE TABLE memos (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER,
    content    TEXT     NOT NULL,
    created_at DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now')),
    updated_at DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now')),
    CONSTRAINT fk_memos_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX idx_memos_user_id ON memos (user_id);

CREATE TABLE revoked_tokens (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    jti        VARCHAR(36) NOT NULL,
    revoked_at DATETIME    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now') || '+00:00'),
    expires_at DATETIME    NOT NULL,
    CONSTRAINT uk_jti UNIQUE (jti)
);
