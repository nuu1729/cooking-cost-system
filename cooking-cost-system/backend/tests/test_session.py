"""ログインの期限と、無効にしたログインが使えなくなることを確認する。"""
from datetime import datetime, timedelta, timezone

import jwt
import pytest
import bcrypt

from api.database import db
from api.utils.auth import TOKEN_LIFETIME
from api.utils.email import generate_verification_token

PASSWORD = 'Current123'


@pytest.fixture
def owner(add_user):
    owner = add_user('owner')
    owner.password_hash = bcrypt.hashpw(PASSWORD.encode(), bcrypt.gensalt(rounds=4)).decode()
    db.session.commit()
    return owner


@pytest.fixture
def login(app, owner):
    def login():
        res = app.test_client().post('/api/auth/login', json={'username': 'owner', 'password': PASSWORD})
        return res.get_json()['data']['token']
    return login


@pytest.fixture
def call(app):
    def call(token, method='GET', path='/api/auth/me', **kwargs):
        return app.test_client().open(path, method=method, headers={'Authorization': f'Bearer {token}'}, **kwargs)
    return call


def test_login_lasts_and_can_be_extended(app, login, call):
    token = login()
    secret = app.config['JWT_SECRET']
    remaining = datetime.fromtimestamp(
        jwt.decode(token, secret, algorithms=['HS256'])['exp'], timezone.utc) - datetime.now(timezone.utc)
    assert timedelta(0) <= TOKEN_LIFETIME - remaining < timedelta(minutes=1)

    extended = call(token, 'POST', '/api/auth/refresh').get_json()['data']['token']
    assert call(extended).status_code == 200
    assert call(token).status_code == 200  # 同時に送っていた通信が失敗しないよう、元のトークンも使える


def test_password_change_logs_out_other_devices(login, call):
    here, other = login(), login()
    other_extended = call(other, 'POST', '/api/auth/refresh').get_json()['data']['token']
    res = call(here, 'PUT', '/api/auth/password', json={'currentPassword': PASSWORD, 'newPassword': 'Changed456'})
    assert call(res.get_json()['data']['token']).status_code == 200
    for token in (here, other, other_extended):
        assert call(token).status_code == 401
        assert call(token, path='/api/auth/status').get_json()['data']['valid'] is False


def test_logout_disables_the_token_until_it_expires(login, call):
    from api.models.revoked_token import RevokedToken
    token = login()
    assert call(token, 'POST', '/api/auth/logout').status_code == 200
    assert call(token).status_code == 401
    left = RevokedToken.query.one().expires_at.replace(tzinfo=timezone.utc) - datetime.now(timezone.utc)
    assert left > TOKEN_LIFETIME - timedelta(minutes=1)


def test_disabled_account_is_logged_out(owner, login, call):
    token = login()
    owner.is_active = False
    db.session.commit()
    assert call(token).status_code == 401


def test_other_kinds_of_tokens_are_rejected(app, owner, call):
    secret = app.config['JWT_SECRET']
    exp = datetime.now(timezone.utc) + timedelta(hours=1)
    old_format = jwt.encode({'sub': str(owner.id), 'exp': exp, 'jti': 'x'}, secret, algorithm='HS256')
    for token in (generate_verification_token(owner.id, secret), old_format, 'broken'):
        assert call(token).status_code == 401
        assert call(token, path='/api/auth/status').get_json()['data']['valid'] is False
