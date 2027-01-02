import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '@/api';
import { Button } from '@/components/ui/button';
import { AUTH_BUTTON } from '@/lib/ui-classes';

type VerifyState = 'verifying' | 'success' | 'error';

const VerifyEmailPage: React.FC = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const [state, setState] = useState<VerifyState>('verifying');
    const [message, setMessage] = useState<string>('メールアドレスを確認しています...');
    // StrictMode の開発時二重実行対策。バックエンドは冪等（確認済みならスキップ）だが、
    // 意図を明示するためガードする。
    const hasCalledRef = useRef(false);

    useEffect(() => {
        if (hasCalledRef.current) return;
        hasCalledRef.current = true;

        const token = searchParams.get('token');
        if (!token) {
            setState('error');
            setMessage('確認リンクが無効です。');
            return;
        }

        authApi.verifyEmail(token)
            .then((response) => {
                setState('success');
                setMessage(response.message || 'メールアドレスの確認が完了しました。');
            })
            .catch((err: any) => {
                setState('error');
                setMessage(err?.response?.data?.message || '確認リンクが無効、または有効期限が切れています。');
            });
    }, [searchParams]);

    return (
        <div className="min-h-screen-dvh w-full bg-white flex flex-col items-center justify-center font-sans text-gray-800 px-4">
            <div className="bg-[#D9D9D9] p-8 rounded-[30px] shadow-lg w-full max-w-md text-center">
                <h2 className="text-2xl font-bold mb-4">メールアドレスの確認</h2>

                {state === 'verifying' && (
                    <p className="text-sm text-gray-700">{message}</p>
                )}

                {state === 'success' && (
                    <>
                        <p role="status" className="text-sm text-green-800 mb-6">{message}</p>
                        <Button type="button"
                            onClick={() => navigate('/login')}
                            variant="ghost" className={AUTH_BUTTON.primary}
                        >
                            ログインページへ
                        </Button>
                    </>
                )}

                {state === 'error' && (
                    <>
                        <p role="alert" className="text-sm text-red-700 mb-6">{message}</p>
                        <Button type="button"
                            onClick={() => navigate('/login')}
                            variant="ghost" className={AUTH_BUTTON.secondary}
                        >
                            ログインページへ戻る
                        </Button>
                    </>
                )}
            </div>
        </div>
    );
};

export default VerifyEmailPage;
