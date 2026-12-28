import { ApiResponse } from '../types';

/** 1回のリクエストで取得する件数（バックエンドの上限と同じ値） */
const PAGE_SIZE = 100;

/**
 * 一覧APIを最後のページまで順に取得し、1つのレスポンスにまとめて返す。
 *
 * 一覧APIは limit を省略すると20件、指定しても最大100件しか返さないため、
 * 全件を表示する画面ではこの関数を通して取得する。
 * 途中のページで失敗した場合は、一部だけを全件と見せないよう失敗レスポンスを返す。
 */
export async function fetchAllPages<T>(
    fetchPage: (page: { limit: number; offset: number }) => Promise<ApiResponse<T[]>>
): Promise<ApiResponse<T[]>> {
    const items: T[] = [];

    for (;;) {
        const res = await fetchPage({ limit: PAGE_SIZE, offset: items.length });
        if (!res.success || !res.data) return res;

        items.push(...res.data);
        if (res.data.length === 0 || items.length >= (res.count ?? 0)) {
            return { ...res, data: items };
        }
    }
}
