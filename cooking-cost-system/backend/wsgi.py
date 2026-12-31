import logging

# フォールバック設定: create_app() 内でロギングが設定される前に起動失敗した場合に備える
# WARNING にすることで create_app() 内部の警告も捕捉できる（CRITICAL だと握りつぶす）
# この設定は起動後もルートロガーに残る（_configure_logging() が設定するのは audit ロガーだけ）。
# INFO に下げると、httpx が D1 への通信のたびにアカウント ID を含む URL を記録するため、下げないこと
logging.basicConfig(level=logging.WARNING)

try:
    from app import create_app
    app = create_app()
except Exception:
    # exc_info=True でスタックトレースを出力するため引数 e は不要（二重出力になる）
    logging.critical('アプリケーション起動失敗', exc_info=True)
    # sys.exit() ではなく raise でGunicornに例外を伝播させる
    # sys.exit(1) だとGunicornがワーカーを再生成し続けエラーループに陥る
    raise
