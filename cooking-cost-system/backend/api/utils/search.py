from sqlalchemy import func


def contains_text(column, text: str):
    """column に text を含む行を絞り込む条件を返す（英大文字・小文字は区別しない）。

    LIKE は使わない。D1 では既定のエスケープ文字がなく `%` `_` を含む語を検索できず、
    パターンも 50 バイト（日本語で約16文字）を超えるとエラーになるため。
    """
    return func.instr(func.lower(column), func.lower(text)) > 0
