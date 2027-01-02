import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { server } from '../../mocks/server';
import DishPage from './dish';

beforeEach(async () => {
    vi.stubGlobal('localStorage', { getItem: () => 'token', removeItem: vi.fn(), setItem: vi.fn() });
    server.use(http.get('*/api/foods/5', () => HttpResponse.json({
        success: true,
        data: {
            id: 5, name: 'カレー', selling_price: 900,
            preps: [{ prep_id: 2, prep_name: 'ソース', prep_unit: 'g', prep_unit_price: 2, amount: 20, cost: 40 }],
        },
    })));
    render(<MemoryRouter initialEntries={['/?id=5']}><Link to="/">新規</Link><DishPage /></MemoryRouter>);
    await screen.findByText('ソース');
});
afterEach(() => { vi.unstubAllGlobals(); });

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });

it('リストの編集中は確定できず、検索欄を書き換えたら選び直すまで保存できない', async () => {
    await userEvent.click(button('ソースを編集'));
    await userEvent.click(button('お品確定'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button('変更を保存').disabled).toBe(false);
    await userEvent.type(screen.getByLabelText('仕込み（検索）'), '2');
    expect(button('変更を保存').disabled).toBe(true);
});

it('編集画面から新規登録へ移ると、前の内容を引き継がない', async () => {
    await userEvent.click(screen.getByRole('link', { name: '新規' }));
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('お品名').value).toBe(''));
    expect(screen.getByLabelText<HTMLInputElement>('販売価格（任意）').value).toBe('');
    expect(screen.queryByText('ソース')).toBeNull();
});

it('同じ仕込みを2回追加できない', async () => {
    server.use(http.get('*/api/preps/search', () => HttpResponse.json({
        success: true, data: [{ id: 2, name: 'ソース', unit: 'g', unit_price: 2 }],
    })));
    await userEvent.type(screen.getByLabelText('仕込み（検索）'), 'ソ');
    await userEvent.click(await screen.findByRole('button', { name: /ソース.*¥/ }));
    await userEvent.type(screen.getByLabelText('量'), '3');
    await userEvent.click(button(/リスト/));
    expect(screen.queryByText('「ソース」はすでに追加されています')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'ソースを編集' })).toHaveLength(1);
});
