import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig, AxiosHeaders } from 'axios';

/** やり直しを続ける時間。サーバーの起動（約1分）より長くする */
const RETRY_FOR_MS = 90_000;
const RETRY_EVERY_MS = 3_000;
/** サーバーは15分使わないと停止するため、それより短い間隔で起動を確かめる */
const AWAKE_FOR_MS = 10 * 60_000;

/**
 * 起動中のサーバーは、すぐに 502 を返すことがある。
 * この応答には CORS ヘッダーがないため、ブラウザからは状態コードのない通信エラーに見える。
 */
const mayBeWaking = (error: unknown) =>
    error instanceof AxiosError
    && navigator.onLine
    && (error.response ? error.response.status === 502 : error.code === AxiosError.ERR_NETWORK);

/**
 * サーバーの起動中に失敗した通信を、起動するまでやり直す。
 * 登録や保存は、途中で切れると届いたかどうか分からず、やり直すと二重になるおそれがある。
 * そのため、先に読み込みで起動を確かめてから1回だけ送る。
 */
export function waitForServerWake(send: AxiosAdapter): AxiosAdapter {
    let lastResponseAt = -Infinity;

    const sendOnce = async (config: InternalAxiosRequestConfig) => {
        try {
            const response = await send(config);
            lastResponseAt = Date.now();
            return response;
        } catch (error) {
            // 401 や 409 などのエラーも、サーバーが動いているから返ってくる
            if (error instanceof AxiosError && error.response && !mayBeWaking(error)) lastResponseAt = Date.now();
            throw error;
        }
    };

    const sendUntilAwake = async (config: InternalAxiosRequestConfig) => {
        const deadline = Date.now() + RETRY_FOR_MS;
        for (;;) {
            try {
                return await sendOnce(config);
            } catch (error) {
                if (!mayBeWaking(error) || Date.now() + RETRY_EVERY_MS > deadline) throw error;
                await new Promise(resolve => setTimeout(resolve, RETRY_EVERY_MS));
            }
        }
    };

    return async config => {
        if (config.method?.toLowerCase() === 'get') return sendUntilAwake(config);

        if (Date.now() - lastResponseAt > AWAKE_FOR_MS) {
            await sendUntilAwake({
                baseURL: config.baseURL,
                url: 'auth/me',
                method: 'get',
                timeout: config.timeout,
                headers: new AxiosHeaders(),
                // ログイン前は 401 が返る。502 以外の応答があれば、起動している
                validateStatus: status => status !== 502,
            });
        }
        return sendOnce(config);
    };
}
