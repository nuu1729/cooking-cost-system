from api.database import db
from datetime import datetime


class UserImage(db.Model):
    """利用者のアイコンとホーム背景。利用者と種類ごとに1枚だけ持つ。"""
    __tablename__ = 'user_images'
    __table_args__ = (db.UniqueConstraint('user_id', 'kind', name='uk_user_image_kind'),)

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    kind = db.Column(db.String(20), nullable=False)
    # URL に使う推測できない値。画像を差し替えるたびに変える
    image_key = db.Column(db.String(32), unique=True, nullable=False)
    mime_type = db.Column(db.String(50), nullable=False)
    # base64。長さを指定すると MySQL では MEDIUMTEXT になる（TEXT は 64KB まで）
    data = db.Column(db.Text(2_000_000), nullable=False)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)
