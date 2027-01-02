import '@testing-library/jest-dom/vitest'; // toHaveAttribute などの型（setup.ts は型チェックの対象外）
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

    it('スワイプせずに、ボタンから編集・削除を開ける', async () => {
        server.use(http.get('*/api/ingredients', () => HttpResponse.json({
            success: true, count: 1, timestamp: '',
            data: [{ id: 1, name: 'トマト', price: 150, quantity: 100, unit: 'g', store: '店', genre: '野菜' }],
        })));
        render(<MemoryRouter initialEntries={['/list']}><ListPage /></MemoryRouter>);

        const toggle = await screen.findByRole('button', { name: 'トマトの操作を開く' }, { timeout: 15000 });
        // テスト環境には CSS がなく、PC 用の表も見えているため、カードの中だけを調べる
        const card = within(toggle.closest<HTMLElement>('.swipeable-card-wrapper')!);
        // 閉じている間は、読み上げにもキーボードにも出さない
        expect(card.queryByRole('button', { name: 'トマトを削除' })).toBeNull();

        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(card.getByRole('button', { name: 'トマトを編集' })).toHaveAttribute('tabindex', '0');

        // Esc で閉じると、ボタンにフォーカスが戻る
        fireEvent.keyDown(card.getByRole('button', { name: 'トマトを編集' }), { key: 'Escape' });
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(toggle).toHaveFocus();

        fireEvent.click(toggle);
        fireEvent.click(card.getByRole('button', { name: 'トマトを削除' }));
        expect(await screen.findByRole('dialog', { name: '削除の確認' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '削除する' })).toBeInTheDocument();
        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    }, 30000);

    it('読み込めなかったときは、0件とは表示せず、再読み込みできる', async () => {
        let fails = true;
        server.use(http.get('*/api/ingredients', () => fails
            ? HttpResponse.json({ success: false, message: 'エラー' }, { status: 500 })
            : HttpResponse.json({ success: true, data: [], count: 0, timestamp: '' })));
        render(<MemoryRouter initialEntries={['/list']}><ListPage /></MemoryRouter>);

        const retry = await screen.findAllByRole('button', { name: '再読み込み' }, { timeout: 15000 });
        expect(screen.queryByText('データがありません')).toBeNull();
        expect(document.querySelector('.info-badge')).toHaveTextContent('全：- 件');

        fails = false;
        fireEvent.click(retry[0]);
        await screen.findAllByText('データがありません', {}, { timeout: 15000 });
        expect(screen.queryByRole('button', { name: '再読み込み' })).toBeNull();
    }, 30000);
});
