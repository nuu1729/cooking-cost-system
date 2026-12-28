import { act, render, screen } from '@testing-library/react';
import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trackSlowRequests } from '../../api/slowRequests';
import ServerWakeNotice from './ServerWakeNotice';

const message = /サーバーを起動しています/;

/** 指定した時間のあとに応答する API を呼び出す */
const request = (ms: number, ok = true) => {
    const client = axios.create({
        adapter: (config: InternalAxiosRequestConfig) => new Promise((resolve, reject) => {
            setTimeout(() => ok
                ? resolve({ data: null, status: 200, statusText: '', headers: {}, config })
                : reject(new AxiosError('失敗', undefined, config)), ms);
        }),
    });
    trackSlowRequests(client);
    client.get('/').catch(() => undefined);
};

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('サーバー起動待ちの案内', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('すぐに応答すれば表示しない', async () => {
        render(<ServerWakeNotice />);
        request(1000);
        await advance(10000);
        expect(screen.queryByText(message)).toBeNull();
    });

    it.each([['成功', true], ['失敗', false]])('応答が遅い間だけ表示し、%sしたら消す', async (_, ok) => {
        render(<ServerWakeNotice />);
        request(60000, ok);
        await advance(4000);
        expect(screen.queryByText(message)).toBeNull();
        await advance(2000);
        expect(screen.queryByText(message)).not.toBeNull();
        await advance(60000);
        expect(screen.queryByText(message)).toBeNull();
    });
});
