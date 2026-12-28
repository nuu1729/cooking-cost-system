import os
import secrets

# create_app() が読み込む config_development.py は import 時に必須の環境変数を検証するため、
# テスト用の値を設定しておく。
os.environ.setdefault('SECRET_KEY', secrets.token_hex(32))
os.environ.setdefault('DATABASE_URL', 'sqlite:///:memory:')
