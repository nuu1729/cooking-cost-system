import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../mocks/server';
import AccountPage from './AccountPage';

vi.setConfig({ testTimeout: 15000 }); // ほかのテストと並行して動くと、入力に5秒以上かかることがある

describe('アカウント画面のパスワード変更', () => {
    let calls: string[];
    let passwordBody: unknown;

    beforeEach(() => {
        calls = [];
        passwordBody = undefined;
        vi.stubGlobal('localStorage', { getItem: () => 'token', removeItem: vi.fn(), setItem: vi.fn() });
        server.use(
            http.put('*/api/auth/profile', () => {
                calls.push('profile');
                return HttpResponse.json({ success: true, data: { username: 'u', email: 'e@example.com', email_verified: true } });
            }),
            http.put('*/api/auth/password', async ({ request }) => {
                calls.push('password');
                passwordBody = await request.json();
                return HttpResponse.json({ success: true });
            }),
        );
        render(<MemoryRouter><AccountPage /></MemoryRouter>);
    });
    afterEach(() => { vi.unstubAllGlobals(); });

    const fill = async (current: string, next: string, confirm: string) => {
        if (current) await userEvent.type(screen.getByLabelText('現在のパスワード'), current);
        if (next) await userEvent.type(screen.getByLabelText('新しいパスワード'), next);
        if (confirm) await userEvent.type(screen.getByLabelText('新しいパスワード（確認）'), confirm);
    };
    const save = () => userEvent.click(screen.getByRole('button', { name: '保存する' }));

    it('入力したパスワードに変更し、入力欄を空にする', async () => {
        await fill('Current123', 'Changed456', 'Changed456');
        await save();
        await screen.findByText('保存しました。');
        expect(passwordBody).toEqual({ currentPassword: 'Current123', newPassword: 'Changed456' });
        expect(screen.getByLabelText<HTMLInputElement>('新しいパスワード').value).toBe('');
    });

    it('新しいパスワードが空なら、パスワードは変更しない', async () => {
        await fill('Current123', '', ''); // ブラウザの自動入力を想定
        await save();
        await screen.findByText('保存しました。');
        expect(calls).toEqual(['profile']);
    });

    it.each([
        ['', 'Changed456', 'Changed456', '現在のパスワードを入力してください'],
        ['Current123', 'short', 'short', 'パスワードは8文字以上で入力してください'],
        ['Current123', 'Changed456', 'Changed457', 'パスワードが一致しません'],
    ])('入力に誤りがあれば何も保存しない（%s / %s / %s）', async (current, next, confirm, message) => {
        await fill(current, next, confirm);
        await save();
        await screen.findByText(message);
        expect(calls).toEqual([]);
    });

    it('現在のパスワードが違うときは、画面内に表示する', async () => {
        server.use(http.put('*/api/auth/password', () => HttpResponse.json(
            { success: false, message: '現在のパスワードが正しくありません' }, { status: 400 })));
        await fill('Wrong1234', 'Changed456', 'Changed456');
        await save();
        await screen.findByText('現在のパスワードが正しくありません');
        await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: '保存する' }).disabled).toBe(false));
        expect(screen.queryByText('保存しました。')).toBeNull();
    });

    it('メールアドレスを書き換えたら、保存する前にログインできなくなることを知らせる', async () => {
        const warning = /管理者の確認が終わるまでログインできません/;
        expect(screen.queryByText(warning)).toBeNull();
        await userEvent.type(screen.getByLabelText('メールアドレス'), 'new@example.com');
        expect(screen.queryByText(warning)).not.toBeNull();
        expect(calls).toEqual([]);
    });
});
