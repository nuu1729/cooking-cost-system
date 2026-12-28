import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { server } from '../../mocks/server';
import ListPage from './list';

const TOTAL = 130;

/** 本物のバックエンドと同じく、limit 省略時は20件・最大100件を返す */
const pagedHandler = (path: string) => http.get(`*/api${path}`, ({ request }) => {
    const params = new URL(request.url).searchParams;
    const limit = Math.min(Number(params.get('limit') ?? 20), 100);
    const offset = Number(params.get('offset') ?? 0);
    const all = Array.from({ length: TOTAL }, (_, i) => ({
        id: i + 1, name: `品目${i + 1}`, price: 100, quantity: 1, unit: 'g', unit_price: 100,
        store: '店', genre: 'その他', selling_price: null, ingredient_names: [], prep_names: [],
    }));
    return HttpResponse.json({
        success: true, data: all.slice(offset, offset + limit), count: TOTAL, timestamp: '',
    });
});

describe('一覧画面', () => {
    // Node 25 以降は Node 自身の localStorage が jsdom のものを隠し、未設定だと undefined になる
    beforeAll(() => { vi.stubGlobal('localStorage', { getItem: () => null }); });
    afterAll(() => { vi.unstubAllGlobals(); });

    it.each([
        ['ingredients', '/ingredients'],
        ['preps', '/preps'],
        ['dishes', '/foods'],
    ])('%s タブで100件を超えるデータも全件表示する', async (tab, path) => {
        server.use(pagedHandler(path));
        render(
            <MemoryRouter initialEntries={[{ pathname: '/list', state: { tab } }]}>
                <ListPage />
            </MemoryRouter>
        );
        // デスクトップ用の表とモバイル用のカードの両方に描画される
        expect((await screen.findAllByText(`品目${TOTAL}`, {}, { timeout: 15000 })).length).toBeGreaterThan(0);
        expect(screen.getByText(String(TOTAL)).closest('.info-badge')).not.toBeNull();
    }, 30000);
});
