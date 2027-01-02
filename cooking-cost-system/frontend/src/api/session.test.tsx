import { render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { server } from '../mocks/server';
import { extendSession } from './session';

const DAY = 24 * 60 * 60;
const tokenExpiringIn = (seconds: number) =>
    `x.${btoa(JSON.stringify({ exp: Date.now() / 1000 + seconds }))}.x`;

let stored: string | null;
let refreshed: number;

beforeEach(() => {
    refreshed = 0;
    vi.stubGlobal('localStorage', {
        getItem: () => stored,
        setItem: (_: string, value: string) => { stored = value; },
        removeItem: () => { stored = null; },
    });
    vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn() })); // jsdom にないため
    server.use(http.post('*/api/auth/refresh', () => {
        refreshed += 1;
        return HttpResponse.json({ success: true, data: { token: 'new' } });
    }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('ログインの期限', () => {
    it('発行から1日以上たっていれば延長する', async () => {
        stored = tokenExpiringIn(28 * DAY);
        await extendSession();
        expect(stored).toBe('new');
    });

    it.each([['発行したばかり', tokenExpiringIn(30 * DAY)], ['読めない', 'broken']])('%sなら延長しない', async (_, token) => {
        stored = token;
        await extendSession();
        expect(refreshed).toBe(0);
        expect(stored).toBe(token);
    });

    it('延長を待つ間にログアウトしたら、ログイン状態に戻さない', async () => {
        stored = tokenExpiringIn(DAY);
        server.use(http.post('*/api/auth/refresh', () => {
            stored = null;
            return HttpResponse.json({ success: true, data: { token: 'new' } });
        }));
        await extendSession();
        expect(stored).toBeNull();
    });

    it('切れていたら、理由を表示してログイン画面を開く', async () => {
        stored = 'expired';
        server.use(http.get('*/api/auth/me', () =>
            HttpResponse.json({ success: false, error: 'UNAUTHORIZED', message: '期限切れ' }, { status: 401 })));
        render(<MemoryRouter initialEntries={['/stores']}><App /></MemoryRouter>);
        await screen.findByText(/ログインの期限が切れました/, {}, { timeout: 5000 });
        await waitFor(() => expect(stored).toBeNull());
    });
});
