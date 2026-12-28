"""アイコンとホーム背景が、ファイルではなく DB に保存されることを確認する。"""
import io

import pytest

from api.controllers.auth import MAX_IMAGE_SIZE, _generate_token
from api.database import db
from api.models.user import User
from api.models.user_image import UserImage

PNG = b'\x89PNG\r\n\x1a\n' + b'\x00\x00\x00\rIHDR' + b'\x00' * 40
JPEG = b'\xff\xd8\xff\xe0' + b'\x11' * 300

KINDS = [('/api/auth/upload-icon', 'icon_url'), ('/api/auth/upload-home-bg', 'home_bg_url')]


def _upload(client, path, content, filename='image.png'):
    return client.post(path, data={'file': (io.BytesIO(content), filename)})


@pytest.mark.parametrize('path, field', KINDS)
def test_uploaded_image_is_served(client, owner, path, field):
    response = _upload(client, path, PNG)
    assert response.status_code == 200
    url = response.get_json()['data'][field]
    assert client.get('/api/auth/me').get_json()['data'][field] == url

    # <img> と同じく、認証なしで取得できる
    image = client.application.test_client().get(url)
    assert image.data == PNG
    assert image.mimetype == 'image/png'
    assert image.headers['X-Content-Type-Options'] == 'nosniff'
    assert 'immutable' in image.headers['Cache-Control']


@pytest.mark.parametrize('path, field', KINDS)
def test_replacing_keeps_only_the_new_image(client, path, field):
    old = _upload(client, path, PNG).get_json()['data'][field]
    new = _upload(client, path, JPEG, 'image.jpg').get_json()['data'][field]
    assert client.get(old).status_code == 404
    assert client.get(new).data == JPEG
    assert UserImage.query.count() == 1


def test_delete_removes_only_the_target(client, owner):
    icon = _upload(client, KINDS[0][0], PNG).get_json()['data']['icon_url']
    background = _upload(client, KINDS[1][0], JPEG).get_json()['data']['home_bg_url']
    assert client.delete('/api/auth/upload-icon').status_code == 200
    assert client.get(icon).status_code == 404
    assert client.get(background).status_code == 200
    db.session.expire_all()
    user = db.session.get(User, owner.id)
    assert (user.icon_url, user.home_bg_url) == (None, background)


def test_images_are_separate_for_each_user(app, client, add_user):
    mine = _upload(client, KINDS[0][0], PNG).get_json()['data']['icon_url']
    token, _, _ = _generate_token(add_user('other').id, app.config['JWT_SECRET'])
    other = app.test_client()
    other.environ_base['HTTP_AUTHORIZATION'] = f'Bearer {token}'
    _upload(other, KINDS[0][0], JPEG)
    other.delete('/api/auth/upload-icon')
    assert client.get(mine).data == PNG


@pytest.mark.parametrize('content', [b'<svg xmlns="http://www.w3.org/2000/svg"/>', b'', PNG + b'\x00' * MAX_IMAGE_SIZE])
def test_invalid_file_is_rejected(client, content):
    assert _upload(client, KINDS[0][0], content).status_code == 400
    assert UserImage.query.count() == 0


def test_largest_image_fits_in_a_d1_row(client):
    content = PNG + b'\x01' * (MAX_IMAGE_SIZE - len(PNG))
    url = _upload(client, KINDS[1][0], content).get_json()['data']['home_bg_url']
    assert client.get(url).data == content
    assert len(UserImage.query.one().data) < 1_900_000


def test_upload_requires_login(app):
    assert _upload(app.test_client(), KINDS[0][0], PNG).status_code == 401
