import { describe, expect, it, vi } from 'vitest';
import { ApiResponse } from '../types';
import { fetchAllPages } from './fetchAllPages';

const ok = (data: number[], count?: number): ApiResponse<number[]> => ({
    success: true, data, count, timestamp: '',
});

/** total 件を持つ一覧API（1回の上限は100件） */
const listApi = (total: number) => vi.fn(async ({ limit, offset }: { limit: number; offset: number }) => {
    const all = Array.from({ length: total }, (_, i) => i);
    return ok(all.slice(offset, offset + Math.min(limit, 100)), total);
});

describe('fetchAllPages', () => {
    it.each([
        [0, 1],
        [21, 1],
        [100, 1],
        [101, 2],
        [250, 3],
    ])('%i件を%i回のリクエストで重複・欠落なく取得する', async (total, requests) => {
        const api = listApi(total);
        const res = await fetchAllPages(api);
        expect(res.data).toEqual(Array.from({ length: total }, (_, i) => i));
        expect(api).toHaveBeenCalledTimes(requests);
    });

    it('途中のページが失敗したら、一部のデータではなく失敗レスポンスを返す', async () => {
        const failure: ApiResponse<number[]> = { success: false, error: 'INTERNAL_ERROR', timestamp: '' };
        const api = vi.fn()
            .mockResolvedValueOnce(ok(Array(100).fill(0), 150))
            .mockResolvedValueOnce(failure);
        expect(await fetchAllPages(api)).toBe(failure);
    });

    it('取得中に件数が減って空のページが返っても終了する', async () => {
        const api = vi.fn()
            .mockResolvedValueOnce(ok(Array(100).fill(0), 150))
            .mockResolvedValueOnce(ok([], 150));
        expect((await fetchAllPages(api)).data).toHaveLength(100);
    });
});
