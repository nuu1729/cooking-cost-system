import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { server } from '../../mocks/server';
import SignupPage from './SignupPage';

afterEach(() => { vi.unstubAllGlobals(); });

// 共通の Input が ref を渡さなくなると、react-hook-form が値を読めず登録できなくなる
it('入力した内容でアカウントを作成できる', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, removeItem: vi.fn(), setItem: vi.fn() });
    let body: unknown;
    server.use(http.post('*/api/auth/register', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ success: true, data: { id: 1 } });
    }));
    render(<MemoryRouter><SignupPage /></MemoryRouter>);

    await userEvent.type(screen.getByLabelText('お名前'), 'demo');
    await userEvent.type(screen.getByLabelText('メールアドレス'), 'demo@example.com');
    const password = screen.getByLabelText<HTMLInputElement>('パスワード');
    await userEvent.type(password, 'Dummy1234');
    await userEvent.type(screen.getByLabelText('パスワード（確認）'), 'Dummy1234');

    await userEvent.click(screen.getByRole('button', { name: 'パスワードを表示' }));
    expect(password.type).toBe('text');

    await userEvent.click(screen.getByRole('button', { name: 'アカウント作成' }));
    await userEvent.click(await screen.findByRole('button', { name: 'この内容でアカウントを作成する' }));
    await screen.findByText('登録を受け付けました');
    // 確認メールは利用者に届かないため、届くように見える案内を出さない
    expect(screen.queryByText(/確認メール/)).toBeNull();
    expect(body).toEqual({ username: 'demo', email: 'demo@example.com', password: 'Dummy1234' });
}, 30000);

it('お名前が短いときは、入力欄の下で知らせる', async () => {
    render(<MemoryRouter><SignupPage /></MemoryRouter>);
    await userEvent.type(screen.getByLabelText('お名前'), ' 山田 ');
    await userEvent.click(screen.getByRole('button', { name: 'アカウント作成' }));
    await screen.findByText('お名前は3文字以上で入力してください');
}, 15000);
