import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { server } from '../../mocks/server';
import AddIngredientPage from './AddIngredientPage';

let created: number;

beforeEach(() => {
    created = 0;
    vi.stubGlobal('localStorage', { getItem: () => 'token', removeItem: vi.fn(), setItem: vi.fn() });
    server.use(
        http.get('*/api/stores', () => HttpResponse.json({ success: true, data: [{ id: 1, name: '店' }] })),
        http.get('*/api/genres', () => HttpResponse.json({ success: true, data: [{ id: 1, name: '野菜' }] })),
        http.post('*/api/ingredients', async () => {
            created += 1;
            await delay(300);
            return HttpResponse.json({ success: true, data: { id: 1 } });
        }),
    );
    render(<MemoryRouter><AddIngredientPage /></MemoryRouter>);
});
afterEach(() => { vi.unstubAllGlobals(); });

const submit = () => userEvent.click(screen.getByRole('button', { name: '食材を登録' }));
const openConfirm = async () => {
    await userEvent.type(screen.getByLabelText('商品名'), '塩');
    await userEvent.type(screen.getByLabelText('価格'), '100');
    await userEvent.type(screen.getByLabelText('量'), '100');
    await userEvent.type(screen.getByLabelText('購入先'), '店');
    await userEvent.click(await screen.findByRole('option', { name: '店' }));
    await userEvent.type(screen.getByLabelText('ジャンル'), '野菜');
    await userEvent.click(await screen.findByRole('option', { name: '野菜' }));
    await submit();
    await screen.findByRole('dialog', { name: '登録内容の確認' });
};

it('未入力があれば、いちばん上の項目へ移動する', async () => {
    await submit();
    expect(document.activeElement?.id).toBe('add-name');
    await userEvent.type(screen.getByLabelText(/商品名/), '塩');
    await submit();
    expect(document.activeElement?.id).toBe('add-price');
});

it('確認画面で Enter を続けて押しても、1件だけ登録する', async () => {
    await openConfirm();
    await waitFor(() => expect(document.activeElement?.textContent).toContain('登録を確定する'));
    await userEvent.keyboard('{Enter}{Enter}');
    await screen.findByRole('dialog', { name: '登録しました！' });
    expect(created).toBe(1);
}, 15000);

it('「戻る」で Enter を押しても登録しない', async () => {
    await openConfirm();
    screen.getByRole('button', { name: /戻る/ }).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(created).toBe(0);
}, 15000);
