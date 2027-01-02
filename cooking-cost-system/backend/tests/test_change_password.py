import bcrypt
import pytest

from api.database import db

CURRENT = 'Current123'


@pytest.fixture
def owner(add_user):
    owner = add_user('owner')
    owner.password_hash = bcrypt.hashpw(CURRENT.encode(), bcrypt.gensalt(rounds=4)).decode()
    db.session.commit()
    return owner


@pytest.fixture
def user(owner):
    return owner


def _change(client, current, new):
    return client.put('/api/auth/password', json={'currentPassword': current, 'newPassword': new})


def _login(app, password):
    return app.test_client().post('/api/auth/login', json={'username': 'owner', 'password': password})


def test_changed_password_replaces_the_old_one(app, client, user):
    assert _change(client, CURRENT, 'Changed456').status_code == 200
    assert _login(app, 'Changed456').status_code == 200
    assert _login(app, CURRENT).status_code == 401


@pytest.mark.parametrize('current', ['Wrong1234', 'A1' + 'a' * 71])
def test_wrong_current_password_is_not_treated_as_logged_out(app, client, user, current):
    """401 を返すと、画面がログイン切れと判断してログアウトしてしまう。"""
    res = _change(client, current, 'Changed456')
    assert res.status_code == 400
    assert res.get_json()['message'] == '現在のパスワードが正しくありません'
    assert _login(app, CURRENT).status_code == 200


@pytest.mark.parametrize('new', ['Short1', 'nouppercase1', 'NOLOWERCASE1', 'NoDigitsHere', 'A1' + 'a' * 71])
def test_invalid_new_password_is_rejected(client, user, new):
    assert _change(client, CURRENT, new).status_code == 400


def test_change_requires_login(app):
    assert _change(app.test_client(), CURRENT, 'Changed456').status_code == 401
