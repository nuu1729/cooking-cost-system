import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { server } from '../mocks/server';
import SearchIngredientPage from './04search/SearchIngredientPage';
import CalculatorPage from './09calculator/CalculatorPage';
import StoresPage from './11stores/StoresPage';
import GenresPage from './12genres/GenresPage';

beforeEach(() => { vi.stubGlobal('localStorage', { getItem: () => 'token', removeItem: vi.fn(), setItem: vi.fn() }); });
afterEach(() => { vi.unstubAllGlobals(); });

it.each([
    ['購入先', 'stores', StoresPage, '購入先が登録されていません'],
    ['ジャンル', 'genres', GenresPage, 'ジャンルが登録されていません'],
    ['食材検索', 'ingredients', SearchIngredientPage, '該当する食材が見つかりませんでした'],
    ['販売価格シミュレーター', 'foods', CalculatorPage, 'お品が登録されていません'],
])('%sを読み込めなかったときは、「ない」とは表示せず、再読み込みできる', async (_, path, Page, empty) => {
    let fails = true;
    server.use(http.get(`*/api/${path}`, () => fails
        ? HttpResponse.json({ success: false, message: 'エラー' }, { status: 500 })
        : HttpResponse.json({ success: true, data: [], count: 0, timestamp: '' })));
    render(<MemoryRouter><Page /></MemoryRouter>);
    if (path === 'ingredients') await userEvent.type(screen.getAllByRole('textbox')[0], '塩');

    const retry = await screen.findByRole('button', { name: '再読み込み' }, { timeout: 10000 });
    expect(screen.queryByText(empty)).toBeNull();
    fails = false;
    await userEvent.click(retry);
    await screen.findByText(empty, {}, { timeout: 10000 });
}, 30000);
