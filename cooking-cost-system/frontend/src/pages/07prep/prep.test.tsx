import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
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
