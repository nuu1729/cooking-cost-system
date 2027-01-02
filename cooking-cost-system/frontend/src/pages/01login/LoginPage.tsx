import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { motion } from 'framer-motion';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { authApi } from '@/api';
import { accountStore } from '@/stores/accountStore';
import { toBackendUrl } from '@/utils/url';
import { CircleUserRound } from 'lucide-react';
import AuthField from '@/components/features/AuthField';
import { Button } from '@/components/ui/button';
import { AUTH_BUTTON } from '@/lib/ui-classes';

// Validation Schema
const schema = yup.object({
    email: yup
        .string()
        .required('メールアドレスは必須です'),
    password: yup
        .string()
        .required('パスワードは必須です')
        .min(1, 'パスワードを入力してください'),
}).required();

type FormData = yup.InferType<typeof schema>;

const LoginPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
    const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent'>('idle');
    const [resendError, setResendError] = useState<string | null>(null);
    const from = (location.state as any)?.from?.pathname ?? '/';

    const {
        register,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<FormData>({
        resolver: yupResolver(schema),
        mode: 'onBlur',
    });

    const onSubmit = async (data: FormData) => {
        setErrorMessage(null);
        setUnverifiedEmail(null);
        setResendState('idle');
        try {
            const response = await authApi.login({
                username: data.email,
                password: data.password
            });

            if (response.success && response.data) {
                localStorage.setItem('authToken', response.data.token);
                const user = response.data.user as any;
                accountStore.initForUser(user.id, user.username, user.email, user.email_verified, toBackendUrl(user.icon_url), toBackendUrl(user.home_bg_url));
                navigate(from, { replace: true });
            } else {
                throw new Error('ログインに失敗しました。');
            }
        } catch (err: any) {
            const code = err?.response?.data?.error;
            const message = err?.response?.data?.message;
            if (code === 'EMAIL_NOT_VERIFIED') {
                setUnverifiedEmail(err?.response?.data?.data?.email || null);
            }
            setErrorMessage(message || 'ログインに失敗しました。時間をおいて再度お試しください。');
        }
    };

    const handleResendVerification = async () => {
        if (!unverifiedEmail) return;
        setResendState('sending');
        setResendError(null);
        try {
            await authApi.resendVerification(unverifiedEmail);
            setResendState('sent');
        } catch {
            setResendState('idle');
            setResendError('送信に失敗しました。時間をおいて再度お試しください。');
        }
    };

    // min-h-screen-dvh + overflow-hidden なし:
    // コンテンツがビューポートより高い場合（モバイル等）は下部が切れずにスクロールできる
    return (
        <div className="min-h-screen-dvh w-full bg-white flex flex-col font-sans text-gray-800">
            {/* Simple Header matching Figma */}
            <header className="h-header bg-[#d9d9d9] flex items-center px-8 border-b border-gray-300">
                <h2 className="text-xl font-bold text-black tracking-tight">
                    料理原価計算システム
                </h2>
            </header>

            <main className="flex-grow flex flex-col md:flex-row items-center justify-center w-full max-w-7xl mx-auto px-0 py-2 md:py-10">

                {/* Left Side: Text */}
                <div className="w-full md:w-1/2 flex items-center justify-center md:justify-start pl-0 md:pl-5 mb-10 md:mb-0">
                    <motion.h1
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.6 }}
                        className="text-4xl md:text-6xl font-bold text-black tracking-wide"
                    >
                        まずは、ログイン
                    </motion.h1>
                </div>

                {/* Right Side: Card */}
                <div className="w-full md:w-1/2 flex justify-center">
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.6, delay: 0.2 }}
                        className="bg-[#D9D9D9] p-6 md:p-8 rounded-[30px] shadow-lg w-full max-w-md flex flex-col items-center"
                    >
                        {/* Icon */}
                        <div className="bg-blue-100 rounded-2xl p-4 mb-4 border-2 border-white shadow-sm">
                            {/* text-blue-500 (#3B82F6) は lucide の stroke="currentColor" に効く */}
                            <CircleUserRound size={48} className="text-blue-500" />
                        </div>

                        {/* Title */}
                        <h2 className="text-3xl font-bold text-black mb-1 font-sans">
                            Log In
                        </h2>
                        <p className="text-gray-500 text-xs mb-4 tracking-wider">
                            セキュアなJWT認証システム
                        </p>

                        {searchParams.has('expired') && (
                            <p role="status" className="mb-3 w-full rounded border border-amber-300 bg-amber-100 p-2 text-center text-xs text-amber-900">
                                ログインの期限が切れました。もう一度ログインしてください。
                            </p>
                        )}

                        {/* Form */}
                        <form onSubmit={handleSubmit(onSubmit)} className="w-full space-y-3">

                            <AuthField
                                id="login-email"
                                label="メールアドレス / ユーザー名"
                                type="text"
                                autoComplete="username"
                                autoCapitalize="none"
                                placeholder="your@email.com またはユーザー名"
                                error={errors.email?.message}
                                {...register('email')}
                            />
                            <AuthField
                                id="login-password"
                                label="パスワード"
                                type="password"
                                revealable
                                autoComplete="current-password"
                                placeholder="パスワードを入力"
                                error={errors.password?.message}
                                {...register('password')}
                            />
                            {/* Error Box */}
                            {errorMessage && (
                                <div role="alert" className="bg-red-100 text-red-700 text-xs p-2 rounded text-center border border-red-200">
                                    {errorMessage}
                                    {unverifiedEmail && (
                                        <div className="mt-2">
                                            <Button
                                                type="button"
                                                onClick={handleResendVerification}
                                                disabled={resendState === 'sending'}
                                                variant="ghost" className="h-auto border-0 p-0 text-xs font-normal text-blue-700 underline hover:bg-transparent hover:text-blue-800 max-sm:min-h-11"
                                            >
                                                {resendState === 'sending' ? '送信中...' : '確認メールを再送する'}
                                            </Button>
                                            {resendState === 'sent' && (
                                                <p className="text-green-800 mt-1">確認メールを再送しました。</p>
                                            )}
                                            {resendError && (
                                                <p className="mt-1">{resendError}</p>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Main Button */}
                            <Button
                                type="submit"
                                disabled={isSubmitting}
                                variant="ghost" className={`${AUTH_BUTTON.primary} mt-2 hover:scale-[1.02]`}
                            >
                                {isSubmitting ? '処理中...' : 'ログイン'}
                            </Button>

                            {/* Create Account Link */}
                            <div className="text-center pt-2">
                                <Button
                                    type="button"
                                    onClick={() => navigate('/signup')}
                                    variant="ghost" className={`${AUTH_BUTTON.link} max-sm:min-h-11`}
                                >
                                    新規アカウント作成
                                </Button>
                            </div>

                            {/* Divider */}
                            <div className="relative flex py-2 items-center">
                                <div className="flex-grow border-t border-gray-400 opacity-50"></div>
                                <span className="flex-shrink-0 mx-4 text-gray-500 text-xs">または</span>
                                <div className="flex-grow border-t border-gray-400 opacity-50"></div>
                            </div>

                            {/* Future Implementations */}
                            <p className="text-center text-[10px] text-gray-500 -mt-2">将来実装予定</p>

                            {/* Social Buttons (Disabled) */}
                            <div className="space-y-3">
                                <Button type="button" disabled variant="ghost" className="h-auto w-full gap-0 border-gray-400 bg-[#C0C0C0] px-4 py-3 font-bold text-gray-600 disabled:opacity-70">
                                    <span className="mr-2 font-serif font-black">G</span> Googleでログイン
                                </Button>
                                <Button type="button" disabled variant="ghost" className="h-auto w-full gap-0 border-gray-400 bg-[#C0C0C0] px-4 py-3 font-bold text-gray-600 disabled:opacity-70">
                                    Appleでログイン
                                </Button>
                            </div>

                        </form>

                        {/* Footer Note */}
                        <div className="mt-4 pt-4 border-t border-gray-400/30 w-full text-center">
                            <p className="text-[10px] text-gray-500">
                                JWT（JSON Web Token）による安全な認証
                            </p>
                        </div>
                    </motion.div>
                </div>

            </main>
        </div>
    );
};

export default LoginPage;
