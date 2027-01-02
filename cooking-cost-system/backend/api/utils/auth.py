from datetime import datetime, timedelta, timezone
from functools import wraps
import hashlib
import hmac
import uuid

from flask import request, g, current_app
import jwt

from api.database import db
from api.models.revoked_token import RevokedToken
from api.models.user import User
from api.utils.response import error

# 画面を開いたときに延長するため、この期間まったく使わなかったときだけ切れる
TOKEN_LIFETIME = timedelta(days=30)


def _password_fingerprint(password_hash: str) -> str:
    """パスワードを変えると変わる値。トークンに入れ、変更前に発行したトークンを無効にする。"""
    secret = current_app.config['JWT_SECRET']
    return hmac.new(secret.encode(), password_hash.encode(), hashlib.sha256).hexdigest()[:32]


def generate_token(user: User) -> tuple[str, str]:
    """ログイン用のトークンと、その期限（ISO 8601）を返す。"""
    expires_at = datetime.now(timezone.utc) + TOKEN_LIFETIME
    token = jwt.encode(
        {
            'sub': str(user.id),
            'exp': expires_at,
            'jti': uuid.uuid4().hex,
            'pwd': _password_fingerprint(user.password_hash),
        },
        current_app.config['JWT_SECRET'],
        algorithm='HS256'
    )
    return token, expires_at.isoformat().replace('+00:00', 'Z')


def verify_token(token: str) -> tuple[int, str]:
    """ログイン用のトークンを確かめ、利用者の ID と jti を返す。無効なら jwt.InvalidTokenError を送出する。

    メール確認用のトークンには jti と pwd がないため、ここで無効になる。
    """
    payload = jwt.decode(
        token, current_app.config['JWT_SECRET'], algorithms=['HS256'],
        options={'require': ['sub', 'exp', 'jti', 'pwd']},
    )
    # リクエストごとに行うため、1回の問い合わせにまとめる
    row = db.session.query(User.id, User.password_hash, User.is_active, RevokedToken.id.label('revoked')).outerjoin(
        RevokedToken, RevokedToken.jti == payload['jti']
    ).filter(User.id == int(payload['sub'])).first()
    if (row is None or not row.is_active or row.revoked is not None
            or not hmac.compare_digest(str(payload['pwd']), _password_fingerprint(row.password_hash))):
        raise jwt.InvalidTokenError('token is no longer valid')
    return row.id, payload['jti']


def require_auth(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        auth_header = request.headers.get('Authorization', '')
        if not auth_header.startswith('Bearer '):
            return error('UNAUTHORIZED', '認証が必要です', 401)
        try:
            g.user_id, g.token_jti = verify_token(auth_header[7:])
        except jwt.ExpiredSignatureError:
            return error('UNAUTHORIZED', 'トークンの有効期限が切れています', 401)
        except jwt.InvalidTokenError:
            return error('UNAUTHORIZED', 'トークンが無効です', 401)

        return f(*args, **kwargs)
    return decorated
