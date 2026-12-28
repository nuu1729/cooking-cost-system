import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { toast } from 'react-hot-toast';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { server } from '../mocks/server';
import apiClient from './client';

const fail = (method: 'get' | 'post' | 'delete', path: string, status: number, message: string) =>
    server.use(http[method](`*/api${path}`, () => HttpResponse.json({ success: false, message }, { status })));

describe('API エラーの通知', () => {
    beforeEach(() => {
        vi.stubGlobal('localStorage', { getItem: () => 'token', removeItem: vi.fn(), setItem: vi.fn() });
        vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn() })); // jsdom にないため
        server.use(
            http.get('*/api/auth/me', () => HttpResponse.json({ success: true, data: { id: 1, username: 'u', email: 'e' } })),
            http.get('*/api/stores', () => HttpResponse.json({ success: true, data: [] })),
        );
    });
    afterEach(() => { toast.remove(); vi.unstubAllGlobals(); });

    const renderStores = async () => {
        render(<MemoryRouter initialEntries={['/stores']}><App /></MemoryRouter>);
        return screen.findByRole('textbox', {}, { timeout: 5000 });
    };

    it.each([[500, 'サーバーエラーが発生しました'], [409, 'その購入先名はすでに登録されています']])(
        '%d のとき、サーバーのメッセージを1件だけ表示する', async (status, message) => {
            fail('post', '/stores', status, message);
            await userEvent.type(await renderStores(), '店');
            await userEvent.click(screen.getByRole('button', { name: /登録/ }));
            await waitFor(() => expect(screen.getAllByText(message)).toHaveLength(1));
        });

    it('画面側で表示するエラーは通知しない', async () => {
        await renderStores();
        fail('delete', '/ingredients/1', 409, '使用中のため削除できません');
        await expect(apiClient.delete('/ingredients/1', { skipErrorToast: true })).rejects.toThrow();
        fail('post', '/auth/login', 401, 'パスワードが違います');
        await expect(apiClient.post('auth/login')).rejects.toThrow();
        expect(screen.queryByText('使用中のため削除できません')).toBeNull();
        expect(screen.queryByText('パスワードが違います')).toBeNull();
    });
});
