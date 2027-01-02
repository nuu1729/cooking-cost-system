import axios, { AxiosError, type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { waitForServerWake } from './serverWake';

type Reply = number | 'network';

/** 呼ばれるたびに replies を順に返す API（最後の応答をくり返す） */
const createClient = (...replies: Reply[]) => {
    const calls: string[] = [];
    const send: AxiosAdapter = async config => {
        calls.push(`${config.method} ${config.url}`);
        const reply = replies[Math.min(calls.length, replies.length) - 1];
        if (reply === 'network') throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config);
        const response = { data: null, status: reply, statusText: '', headers: {}, config };
        if (config.validateStatus?.(reply)) return response;
        throw new AxiosError('失敗', undefined, config, null, response);
    };
    return { calls, client: axios.create({ adapter: waitForServerWake(send) }) };
};

const settle = async (request: Promise<unknown>, ms: number) => {
    const result = request.then(() => 'ok', () => 'error');
    await vi.advanceTimersByTimeAsync(ms);
    return Promise.race([result, Promise.resolve('pending')]);
};

describe('サーバー起動中のやり直し', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

    it.each<Reply>(['network', 502])('読み込みは、%s の間やり直して成功する', async reply => {
        const { client, calls } = createClient(reply, reply, 200);
        expect(await settle(client.get('items'), 10_000)).toBe('ok');
        expect(calls).toHaveLength(3);
    });

    it('起動しなければ、約90秒でエラーにする', async () => {
        const { client } = createClient('network');
        const request = client.get('items');
        expect(await settle(request, 80_000)).toBe('pending');
        expect(await settle(request, 15_000)).toBe('error');
    });

    it.each<Reply>([401, 404, 500])('サーバーが返した %d はやり直さない', async status => {
        const { client, calls } = createClient(status);
        expect(await settle(client.get('items'), 0)).toBe('error');
        expect(calls).toHaveLength(1);
    });

    it('オフラインならやり直さない', async () => {
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        const { client, calls } = createClient('network');
        expect(await settle(client.get('items'), 0)).toBe('error');
        expect(calls).toHaveLength(1);
    });

    it('保存は、起動を確かめてから1回だけ送る', async () => {
        const { client, calls } = createClient('network', 401, 200);
        expect(await settle(client.post('items'), 10_000)).toBe('ok');
        expect(calls).toEqual(['get auth/me', 'get auth/me', 'post items']);
    });

    it('保存の途中で切れても、送り直さない', async () => {
        const { client, calls } = createClient(401, 'network');
        expect(await settle(client.post('items'), 100_000)).toBe('error');
        expect(calls).toEqual(['get auth/me', 'post items']);
    });

    it('起動しなければ、保存を送らない', async () => {
        const { client, calls } = createClient('network');
        expect(await settle(client.post('items'), 100_000)).toBe('error');
        expect(calls).not.toContain('post items');
    });

    it('直前に応答があれば確かめず、10分を過ぎたら確かめ直す', async () => {
        const { client, calls } = createClient(200);
        await client.get('items');
        await client.post('items');
        expect(calls).toEqual(['get items', 'post items']);
        vi.advanceTimersByTime(11 * 60_000);
        await client.put('items');
        expect(calls.slice(2)).toEqual(['get auth/me', 'put items']);
    });
});
