import { userApi } from './user';

const DAY_MS = 24 * 60 * 60 * 1000;
/** サーバーは30日の期限で発行する。1日1回ほど延長すれば、使っている間は切れない */
const REFRESH_WHEN_LESS_THAN_MS = 29 * DAY_MS;

const expiresAt = (token: string): number => {
    try {
        const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        return JSON.parse(atob(payload)).exp * 1000;
    } catch {
        return Infinity; // 読めないトークンは延長しない。無効ならサーバーが 401 を返す
    }
};

/** ログインの期限を延ばす。失敗しても今のログインは使えるため、何もしない */
export const extendSession = async () => {
    const token = localStorage.getItem('authToken');
    if (!token || expiresAt(token) - Date.now() > REFRESH_WHEN_LESS_THAN_MS) return;
    try {
        const res = await userApi.refreshToken();
        // 待っている間にログアウトしていたら、ログイン状態に戻さない
        if (res.data?.token && localStorage.getItem('authToken') === token) {
            localStorage.setItem('authToken', res.data.token);
        }
    } catch {
        // 次に開いたときに、もう一度試す
    }
};
