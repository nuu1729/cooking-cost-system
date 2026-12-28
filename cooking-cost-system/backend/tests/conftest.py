import functools
import os
import secrets
import sys

# create_app() が読み込む config_development.py は import 時に必須の環境変数を検証するため、
# テスト用の値を設定しておく。
os.environ.setdefault('SECRET_KEY', secrets.token_hex(32))
os.environ.setdefault('DATABASE_URL', 'sqlite:///:memory:')

import httpx
import pytest

from api.controllers.auth import _generate_token
from api.database import db
from api.models.user import User
from app import create_app
from fake_d1 import FakeD1

D1_ENV = {
    'APP_ENV': 'production',
    'SECRETS_DIR': '/nonexistent',
    'JWT_SECRET': 'j' * 64,
    'CF_ACCOUNT_ID': 'account',
    'CF_D1_DATABASE_ID': 'database',
    'CF_D1_API_TOKEN': 'token',
    'CORS_ORIGIN': 'https://example.com',
    'RESEND_API_KEY': 'resend',
    'RESEND_FROM_EMAIL': 'noreply@example.com',
    'FRONTEND_URL': 'https://example.com',
}


@pytest.fixture
def d1(monkeypatch):
    """D1 の代わりに FakeD1 へ接続する本番設定にする。"""
    fake = FakeD1()
    for name, value in D1_ENV.items():
        monkeypatch.setenv(name, value)
    # 設定は import 時に環境変数を読むため、読み込み直させる
    monkeypatch.delitem(sys.modules, 'config_production', raising=False)
    monkeypatch.setattr(httpx, 'Client', functools.partial(
        httpx.Client, transport=httpx.MockTransport(fake.handle)))
    yield fake
    sys.modules.pop('config_production', None)
    fake.db.close()


@pytest.fixture(params=['sqlite', 'd1'])
def app(request, monkeypatch):
    """SQLite（開発用の設定）と D1（本番の設定）の両方で、同じテストを実行する。"""
    if request.param == 'd1':
        request.getfixturevalue('d1')
    else:
        monkeypatch.setenv('APP_ENV', 'test')
    app = create_app()
    with app.app_context():
        yield app
        db.session.remove()
        if request.param == 'sqlite':
            db.drop_all()


@pytest.fixture
def add_user(app):
    def add(name):
        user = User(username=name, email=f'{name}@example.com', password_hash='x', email_verified=True)
        db.session.add(user)
        db.session.commit()
        return user
    return add


@pytest.fixture
def owner(add_user):
    return add_user('owner')


@pytest.fixture
def client(app, owner):
    """owner としてログイン済みのクライアント。"""
    token, _, _ = _generate_token(owner.id, app.config['JWT_SECRET'])
    client = app.test_client()
    client.environ_base['HTTP_AUTHORIZATION'] = f'Bearer {token}'
    return client
