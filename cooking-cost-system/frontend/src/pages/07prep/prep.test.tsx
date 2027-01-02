import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { toast } from 'react-hot-toast';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../mocks/server';
import PrepPage from './prep';

describe('仕込み画面の食材の候補', () => {
    beforeEach(() => {
        vi.stubGlobal('localStorage', { getItem: () => 'token', removeItem: vi.fn(), setItem: vi.fn() });
        server.use(http.get('*/api/ingredients/search', () => HttpResponse.json({
            success: true,
            data: [{ id: 1, name: 'トマト缶', price: 98, quantity: 400, unit: 'g', store: 'スーパー', genre: '野菜' }],
        })));
        render(<MemoryRouter><PrepPage /></MemoryRouter>);
    });
    afterEach(() => { vi.unstubAllGlobals(); });

    it('キーボードだけで選び、続けて量を入力できる', async () => {
        const search = screen.getByLabelText<HTMLInputElement>('商品名（検索）');
        await userEvent.type(search, 'トマト');
        await screen.findByRole('button', { name: /トマト缶/ });
        await userEvent.tab();
        await userEvent.keyboard('{Enter}');
        expect(search.value).toBe('トマト缶');
        expect(document.activeElement).toBe(screen.getByLabelText('量'));
        expect(screen.queryByRole('button', { name: /トマト缶/ })).toBeNull();
    });
});

describe('仕込み画面で、意図しない内容のまま確定させない', () => {
    beforeEach(() => {
        vi.stubGlobal('localStorage', { getItem: () => 'token', removeItem: vi.fn(), setItem: vi.fn() });
        server.use(
            http.get('*/api/ingredients/search', () => HttpResponse.json({
                success: true, data: [{ id: 1, name: 'トマト', price: 100, quantity: 100, unit: 'g', store: '店' }],
            })),
            http.get('*/api/preps/5', () => HttpResponse.json({
                success: true,
                data: {
                    id: 5, name: 'ソース', quantity: 50, unit: 'g',
                    ingredients: [{
                        ingredient_id: 2, ingredient_name: '玉ねぎ', ingredient_unit: 'g', ingredient_store: '店',
                        ingredient_price: 100, ingredient_quantity: 100, ingredient_unit_price: 1, amount: 20, cost: 20,
                    }],
                },
            })),
        );
    });
    afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

    const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
    const openSaved = async () => {
        render(<MemoryRouter initialEntries={['/?id=5']}><Link to="/">新規</Link><PrepPage /></MemoryRouter>);
        await screen.findByText('玉ねぎ');
    };

    it('検索欄を書き換えたら、前に選んだ食材は追加できない', async () => {
        render(<MemoryRouter><PrepPage /></MemoryRouter>);
        const search = screen.getByLabelText('商品名（検索）');
        await userEvent.type(search, 'トマト');
        await userEvent.click(await screen.findByRole('button', { name: /トマト/ }));
        await userEvent.type(screen.getByLabelText('量'), '10');
        expect(button(/リスト/).disabled).toBe(false);
        await userEvent.type(search, '缶');
        expect(button(/リスト/).disabled).toBe(true);
        expect(screen.queryByText('候補から食材を選んでください')).not.toBeNull();
    });

    it('リストの編集中は確定できず、キャンセルすれば確定できる', async () => {
        const notify = vi.spyOn(toast, 'error');
        await openSaved();
        await userEvent.click(button('玉ねぎを編集'));
        await userEvent.click(button('仕込み確定'));
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(notify).toHaveBeenCalledWith(expect.stringContaining('編集中の食材があります'));
        await userEvent.click(button('キャンセル'));
        await userEvent.click(button('仕込み確定'));
        expect(screen.queryByRole('dialog')).not.toBeNull();
    });

    it('編集中の食材を削除したら、編集をやめる', async () => {
        await openSaved();
        await userEvent.click(button('玉ねぎを編集'));
        await userEvent.click(button('玉ねぎを削除'));
        expect(button(/リスト/).disabled).toBe(true);
        expect(screen.queryByRole('button', { name: '変更を保存' })).toBeNull();
    });

    it('編集画面から新規登録へ移ると、前の内容を引き継がない', async () => {
        await openSaved();
        await userEvent.click(screen.getByRole('link', { name: '新規' }));
        await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('仕込み名').value).toBe(''));
        expect(screen.queryByText('玉ねぎ')).toBeNull();
    });

    it('1円未満の原価も0円にせず、そのまま合計する', async () => {
        server.use(http.get('*/api/ingredients/search', () => HttpResponse.json({
            success: true, data: [{ id: 3, name: '塩', price: 100, quantity: 1000, unit: 'g', store: '店' }],
        })));
        await openSaved();
        await userEvent.type(screen.getByLabelText('商品名（検索）'), '塩');
        await userEvent.click(await screen.findByRole('button', { name: /塩/ }));
        await userEvent.type(screen.getByLabelText('量'), '3');
        await screen.findByDisplayValue('0.3');
        await userEvent.click(button(/リスト/));
        await waitFor(() => expect(document.body.textContent).toContain('20.3'));
    }, 15000);
});
