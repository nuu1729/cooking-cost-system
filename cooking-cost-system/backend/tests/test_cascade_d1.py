"""D1 向けの原価カスケードが、更新日時も含めて正しい SQL を組み立てることを確認する。"""
from datetime import datetime

import pytest

from api.database import db
from api.models.item import Item, ItemRelation
from api.utils import cascade
from app import create_app


@pytest.fixture
def app(monkeypatch):
    monkeypatch.setenv('APP_ENV', 'test')
    app = create_app()
    with app.app_context():
        yield app
        db.session.remove()
        db.drop_all()


def _add_item(name, item_type, unit_price):
    item = Item(name=name, item_type=item_type, store='店', price=unit_price,
                quantity=1, unit='g', unit_price=unit_price, updated_at=datetime(2020, 1, 1))
    db.session.add(item)
    db.session.flush()
    return item


def test_d1_cascade_updates_cost_and_updated_at(app, monkeypatch):
    ingredient, prep, dish = _add_item('食材', 1, 50), _add_item('仕込み', 2, 10), _add_item('お品', 3, 10)
    db.session.add_all([
        ItemRelation(parent_item_id=prep.id, child_item_id=ingredient.id, amount=2, cost=10),
        ItemRelation(parent_item_id=dish.id, child_item_id=prep.id, amount=3, cost=10),
    ])
    db.session.commit()

    def execute(statements):
        for sql, params in statements:
            db.session.connection().exec_driver_sql(sql, tuple(params))
        db.session.commit()

    monkeypatch.setattr(cascade, '_is_d1', lambda: True)
    monkeypatch.setattr(cascade, '_d1_batch_execute', execute)
    ids = (ingredient.id, prep.id, dish.id)
    before = datetime.utcnow()
    cascade.cascade_from_ingredient(ids[0])

    rows = [db.session.connection().exec_driver_sql(
        'SELECT price, updated_at FROM items WHERE id = ?', (i,)).fetchone() for i in ids[1:]]
    assert [row[0] for row in rows] == [100, 300]
    assert all(datetime.fromisoformat(row[1]) >= before for row in rows)
