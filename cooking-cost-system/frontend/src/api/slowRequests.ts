import type { AxiosInstance } from 'axios';

/** 応答がこの時間を超えたら、サーバーの起動待ちとみなす */
const SLOW_AFTER_MS = 5000;

const slowRequests = new Set<object>();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach(listener => listener());

export const subscribeSlowRequests = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

export const hasSlowRequests = () => slowRequests.size > 0;

/** 応答に時間がかかっているリクエストがあるかを追跡する */
export function trackSlowRequests(client: AxiosInstance) {
    const timers = new WeakMap<object, ReturnType<typeof setTimeout>>();

    const finish = (config?: object) => {
        if (!config) return;
        clearTimeout(timers.get(config));
        if (slowRequests.delete(config)) notify();
    };

    client.interceptors.request.use(config => {
        timers.set(config, setTimeout(() => {
            slowRequests.add(config);
            notify();
        }, SLOW_AFTER_MS));
        return config;
    });
    client.interceptors.response.use(
        response => {
            finish(response.config);
            return response;
        },
        error => {
            finish(error.config);
            return Promise.reject(error);
        },
    );
}
