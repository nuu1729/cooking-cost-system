"""材料の価格変更が、仕込みとお品の原価・更新日時に反映されることを確認する。"""
from datetime import datetime

import pytest

from api.database import db
from api.models.item import Item, ItemRelation


@pytest.fixture
def menu(owner):
    """食材 → 仕込み2品 → お品（両方の仕込みを使う）を作り、ID を返す。"""
    def add(name, item_type):
        item = Item(user_id=owner.id, name=name, item_type=item_type, store='店', price=10, quantity=1,
                    unit='g', unit_price=10, updated_at=datetime(2020, 1, 1))
        db.session.add(item)
        db.session.flush()
        return item.id

    ingredient, prep1, prep2, dish = add('食材', 1), add('仕込み1', 2), add('仕込み2', 2), add('お品', 3)
    db.session.add_all([
        ItemRelation(parent_item_id=prep1, child_item_id=ingredient, amount=2, cost=20),
        ItemRelation(parent_item_id=prep2, child_item_id=ingredient, amount=3, cost=30),
        ItemRelation(parent_item_id=dish, child_item_id=prep1, amount=1, cost=10),
        ItemRelation(parent_item_id=dish, child_item_id=prep2, amount=2, cost=20),
    ])
    db.session.commit()
    db.session.remove()
    return ingredient, prep1, prep2, dish


def _prices(*ids):
    db.session.remove()
    items = [db.session.get(Item, i) for i in ids]
    assert all(item.updated_at.year > 2020 for item in items)
    return [float(item.price) for item in items]


def test_ingredient_price_reaches_preps_and_dish(client, menu):
    ingredient, prep1, prep2, dish = menu
    assert client.put(f'/api/ingredients/{ingredient}', json={'price': 50}).status_code == 200
    assert _prices(prep1, prep2, dish) == [100, 150, 100 + 150 * 2]


def test_prep_change_reaches_dish(client, menu):
    ingredient, prep1, _, dish = menu
    res = client.put(f'/api/preps/{prep1}', json={'items': [{'ingredient_id': ingredient, 'amount': 5}]})
    assert res.status_code == 200
    assert _prices(prep1, dish) == [50, 50 + 10 * 2]
