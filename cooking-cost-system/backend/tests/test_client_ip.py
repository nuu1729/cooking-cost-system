"""本番（Render）で、アクセス元の IP アドレスを正しく判定できることを確認する。

X-Forwarded-For の並びは、本番で確認した「利用者, Cloudflare, Render 内部」に合わせている。
"""
import logging

import pytest

from api.extensions import limiter
from app import create_app

USER_IP = '198.51.100.1'


@pytest.fixture
def client(d1):
    app = create_app()
    limiter.reset()
    yield app.test_client()
    limiter.reset()


def _login(client, user_ip=USER_IP, spoofed='', hop=1, body=None):
    return client.post(
        '/api/auth/login',
        json=body or {},
        headers={'X-Forwarded-For': f'{spoofed}{user_ip}, 172.70.0.{hop}, 10.30.0.{hop}'},
        environ_base={'REMOTE_ADDR': f'10.24.0.{hop}'},
    ).status_code


def test_limit_counts_per_user_even_if_proxies_change(client):
    assert [_login(client, hop=i) for i in range(1, 12)] == [400] * 10 + [429]


def test_limit_is_not_shared_between_users(client):
    for _ in range(11):
        _login(client)
    assert _login(client, user_ip='198.51.100.2') == 400


def test_limit_cannot_be_bypassed_with_spoofed_header(client):
    statuses = [_login(client, spoofed=f'203.0.113.{i},') for i in range(1, 12)]
    assert statuses == [400] * 10 + [429]


def test_audit_log_ignores_spoofed_header(client, monkeypatch):
    messages = []
    handler = logging.Handler()
    handler.emit = lambda record: messages.append(record.getMessage())
    audit_logger = logging.getLogger('audit')
    monkeypatch.setattr(audit_logger, 'handlers', [handler])

    body = {'username': 'someone', 'password': 'wrong-password'}
    assert _login(client, spoofed='203.0.113.9,', body=body) == 401
    assert messages == [f'LOGIN_FAILURE identifier=someone ip={USER_IP}']
