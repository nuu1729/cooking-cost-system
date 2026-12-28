-- アイコンとホーム背景の画像。コンテナのディスクは再起動で消えるため、DB に保存する。
-- D1 は 1 行 2MB まで。data は base64 なので、元の画像は 1MB 以下に制限している。
CREATE TABLE user_images (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER     NOT NULL,
    kind       VARCHAR(20) NOT NULL,
    image_key  VARCHAR(32) NOT NULL,
    mime_type  VARCHAR(50) NOT NULL,
    data       TEXT        NOT NULL,
    updated_at DATETIME    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now')),
    CONSTRAINT uk_user_image_kind UNIQUE (user_id, kind),
    CONSTRAINT uk_image_key       UNIQUE (image_key),
    CONSTRAINT fk_user_images_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);
