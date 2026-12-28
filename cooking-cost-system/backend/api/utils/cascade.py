from api.database import db
from api.models.item import Item, ItemRelation


def _recalculate_cost(item_id: int, item_type: int) -> None:
    """材料の現在の単価から、仕込みまたはお品の原価を再計算する。commit は呼び出し元で行う。"""
    item = Item.query.filter_by(id=item_id, item_type=item_type).first()
    if not item:
        return

    rels = db.session.query(ItemRelation, Item).join(
        Item, ItemRelation.child_item_id == Item.id
    ).filter(ItemRelation.parent_item_id == item_id).all()

    if not rels:
        return

    total_cost = 0.0
    for rel, material in rels:
        cost = round(float(material.unit_price) * float(rel.amount), 2)
        total_cost += cost
        rel.cost = cost

    item.price = round(total_cost, 2)
    item.unit_price = round(float(item.price) / float(item.quantity), 4)


def _parent_ids(child_ids: list[int], item_type: int) -> list[int]:
    """child_ids のいずれかを材料に使う、仕込みまたはお品の ID を返す。"""
    return [
        r[0] for r in db.session.query(ItemRelation.parent_item_id)
        .join(Item, ItemRelation.parent_item_id == Item.id)
        .filter(ItemRelation.child_item_id.in_(child_ids), Item.item_type == item_type)
        .distinct().all()
    ]


def cascade_from_prep(prep_ids: list[int]) -> None:
    """仕込みの単価変更を、それを使うお品へ伝播する。commit は呼び出し元で行う。"""
    for dish_id in _parent_ids(prep_ids, item_type=3):
        _recalculate_cost(dish_id, item_type=3)


def cascade_from_ingredient(ingredient_id: int) -> None:
    """食材の単価変更を、仕込み → お品へ伝播する。commit は呼び出し元で行う。"""
    prep_ids = _parent_ids([ingredient_id], item_type=2)
    for prep_id in prep_ids:
        _recalculate_cost(prep_id, item_type=2)
    if prep_ids:
        cascade_from_prep(prep_ids)
