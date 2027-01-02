import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { server } from '../../mocks/server';
import EditIngredientPage from './EditIngredientPage';

let saved: unknown;

beforeEach(async () => {
    saved = undefined;
    vi.stubGlobal('localStorage', { getItem: () => 'token', removeItem: vi.fn(), setItem: vi.fn() });
    const salt = { id: 1, name: '塩', price: 100, quantity: 100, unit: 'g', store: '店', store_id: 1, genre_id: 1 };
    server.use(
        http.get('*/api/ingredients/1', () => HttpResponse.json({ success: true, data: salt })),
        http.get('*/api/ingredients', () => HttpResponse.json({ success: true, data: [] })),
        http.get('*/api/stores', () => HttpResponse.json({ success: true, data: [{ id: 1, name: '店' }] })),
        http.get('*/api/genres', () => HttpResponse.json({ success: true, data: [{ id: 1, name: '調味料' }] })),
        http.put('*/api/ingredients/1', async ({ request }) => {
            saved = await request.json();
            return HttpResponse.json({ success: true, data: salt });
        }),
    );
    render(<MemoryRouter initialEntries={['/?id=1']}><EditIngredientPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('商品名').value).toBe('塩'));
});
afterEach(() => { vi.unstubAllGlobals(); });

const confirm = async () => {
    await userEvent.click(screen.getByRole('button', { name: '変更を確定' }));
    await userEvent.click(await screen.findByRole('button', { name: /情報を更新する/ }));
    await waitFor(() => expect(saved).toBeDefined());
};

it('別の食材を検索しても、選択中の食材の名前は変わらない', async () => {
    await userEvent.type(screen.getByLabelText('編集する食材を検索'), '玉ねぎ');
    await confirm();
    expect(saved).toMatchObject({ id: 1, name: '塩' });
}, 15000);

it('商品名の欄で名前を変えられる', async () => {
    await userEvent.type(screen.getByLabelText('商品名'), '（粗塩）');
    await confirm();
    expect(saved).toMatchObject({ id: 1, name: '塩（粗塩）' });
}, 15000);
