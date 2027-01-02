import React, { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { motion } from 'framer-motion';
import FocusLock from 'react-focus-lock';
import { useNavigate } from 'react-router-dom';
import { signinApi, authApi } from '@/api';
import { CircleUserRound, X } from 'lucide-react';
import AuthField from '@/components/features/AuthField';
import { Button } from '@/components/ui/button';
import { AUTH_BUTTON } from '@/lib/ui-classes';

// Validation Schema
const schema = yup.object({
    name: yup
        .string()
        .required('お名前は必須です'),
    email: yup
        .string()
        .email('有効なメールアドレスを入力してください')
        .required('メールアドレスは必須です'),
    password: yup
        .string()
        .required('パスワードは必須です')
        .min(8, 'パスワードは8文字以上で入力してください')
        .test('password-has-lower', 'パスワードに小文字英字を含めてください', (v) => !v || /[a-z]/.test(v))
        .test('password-has-upper', 'パスワードに大文字英字を含めてください', (v) => !v || /[A-Z]/.test(v))
        .test('password-has-digit', 'パスワードに数字を含めてください', (v) => !v || /[0-9]/.test(v)),
    confirmPassword: yup
        .string()
        .required('パスワード（確認）は必須です')
        .oneOf([yup.ref('password')], 'パスワードが一致しません'),
}).required();

type FormData = yup.InferType<typeof schema>;

const SignupPage: React.FC = () => {
    const navigate = useNavigate();
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [isTermsOpen, setIsTermsOpen] = useState(false);
    const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
    
    // Confirmation Modal State
    const [isConfirmOpen, setIsConfirmOpen] = useState(false);
    const [isRegistering, setIsRegistering] = useState(false);
    const [pendingData, setPendingData] = useState<FormData | null>(null);

    // Registration Complete State（メール確認待ち）
    const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
    const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent'>('idle');
    const [resendError, setResendError] = useState<string | null>(null);

    const {
        register,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<FormData>({
        resolver: yupResolver(schema),
        mode: 'onBlur',
    });

    const onFormSubmit = (data: FormData) => {
        setErrorMessage(null);
        setPendingData(data);
        setIsConfirmOpen(true);
    };

    const handleFinalSubmit = async () => {
        if (!pendingData) return;
        setIsRegistering(true); // 続けて押したときに、二重に登録しないようにする

        try {
            const response = await signinApi.register({
                username: pendingData.name,
                email: pendingData.email,
                password: pendingData.password
            });
            if (response.success && response.data) {
                setIsConfirmOpen(false);
                setRegisteredEmail(pendingData.email);
            }
        } catch (err: any) {
            setIsConfirmOpen(false);
            const status = err?.response?.status;
            const message = err?.response?.data?.message;
            if (status === 409) {
                setErrorMessage(`${message || 'このユーザー名またはメールアドレスは既に登録されています。'} → ログインページからサインインしてください。`);
            } else {
                setErrorMessage(message || 'アカウント作成に失敗しました。時間をおいて再度お試しください。');
            }
        } finally {
            setIsRegistering(false);
        }
    };

    const handleResendVerification = async () => {
        if (!registeredEmail) return;
        setResendState('sending');
        setResendError(null);
        try {
            await authApi.resendVerification(registeredEmail);
            setResendState('sent');
        } catch {
            setResendState('idle');
            setResendError('送信に失敗しました。時間をおいて再度お試しください。');
        }
    };

    // サインアップ完了 → メール確認待ち画面
    if (registeredEmail) {
        return (
            <div className="min-h-screen-dvh w-full bg-white flex flex-col items-center justify-center font-sans text-gray-800 px-4">
                <div className="bg-[#D9D9D9] p-8 rounded-[30px] shadow-lg w-full max-w-md text-center">
                    <h2 className="text-2xl font-bold mb-4">確認メールを送信しました</h2>
                    <p className="text-sm text-gray-700 mb-2">
                        <span className="font-semibold">{registeredEmail}</span> 宛に確認メールを送信しました。
                    </p>
                    <p className="text-sm text-gray-700 mb-6">
                        メール内のリンクをクリックして、メールアドレスの確認を完了してください。
                    </p>

                    <Button type="button"
                        onClick={handleResendVerification}
                        disabled={resendState === 'sending'}
                        variant="ghost" className={`${AUTH_BUTTON.primary} mb-3`}
                    >
                        {resendState === 'sending' ? '送信中...' : '確認メールを再送する'}
                    </Button>
                    {resendState === 'sent' && (
                        <p role="status" className="text-xs text-green-800 mb-3">確認メールを再送しました。</p>
                    )}
                    {resendError && (
                        <p role="alert" className="text-xs text-red-700 mb-3">{resendError}</p>
                    )}

                    <Button type="button"
                        onClick={() => navigate('/login')}
                        variant="ghost" className={AUTH_BUTTON.secondary}
                    >
                        ログインページへ
                    </Button>
                </div>
            </div>
        );
    }

    // min-h-screen-dvh + overflow-hidden なし:
    // コンテンツがビューポートより高い場合（モバイル等）は下部が切れずにスクロールできる
    return (
        <div className="min-h-screen-dvh w-full bg-white flex flex-col font-sans text-gray-800">
            {/* Header */}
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
                        アカウント作成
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
                            Sign Up
                        </h2>
                        <p className="text-gray-500 text-xs mb-3 tracking-wider">
                            新規アカウントを作成して利用を開始
                        </p>

                        {/* Form */}
                        <form onSubmit={handleSubmit(onFormSubmit)} className="w-full space-y-2">

                            <AuthField
                                id="signup-name"
                                label="お名前"
                                type="text"
                                autoComplete="username"
                                placeholder="山田 太郎"
                                error={errors.name?.message}
                                {...register('name')}
                            />
                            <AuthField
                                id="signup-email"
                                label="メールアドレス"
                                type="email"
                                autoComplete="email"
                                placeholder="your@email.com"
                                error={errors.email?.message}
                                {...register('email')}
                            />
                            <AuthField
                                id="signup-password"
                                label="パスワード"
                                type="password"
                                revealable
                                autoComplete="new-password"
                                placeholder="8文字以上（大文字・小文字・数字を含む）"
                                error={errors.password?.message}
                                {...register('password')}
                            />
                            <AuthField
                                id="signup-confirm-password"
                                label="パスワード（確認）"
                                type="password"
                                revealable
                                autoComplete="new-password"
                                placeholder="パスワードを再入力"
                                error={errors.confirmPassword?.message}
                                {...register('confirmPassword')}
                            />
                            {/* Terms and Privacy Links */}
                            <div className="text-xs text-gray-500 text-center">
                                アカウントを作成することで、
                                <Button type="button" onClick={() => setIsTermsOpen(true)} variant="ghost" className={`${AUTH_BUTTON.link} mx-1 text-xs font-normal`}>
                                    利用規約
                                </Button>
                                と
                                <Button type="button" onClick={() => setIsPrivacyOpen(true)} variant="ghost" className={`${AUTH_BUTTON.link} mx-1 text-xs font-normal`}>
                                    プライバシーポリシー
                                </Button>
                                に同意したものとみなされます。
                            </div>

                            {/* Error Box */}
                            {errorMessage && (
                                <div role="alert" className="bg-red-100 text-red-700 text-xs p-3 rounded border border-red-200 space-y-2">
                                    <p className="text-center">{errorMessage}</p>
                                    <div className="text-center">
                                        <Button
                                            type="button"
                                            onClick={() => navigate('/login')}
                                            variant="ghost" className={`${AUTH_BUTTON.link} text-xs max-sm:min-h-11`}
                                        >
                                            ログインページへ →
                                        </Button>
                                    </div>
                                </div>
                            )}

                            {/* Submit Button */}
                            <Button
                                type="submit"
                                disabled={isSubmitting}
                                variant="ghost" className={`${AUTH_BUTTON.primary} mt-2 hover:scale-[1.02]`}
                            >
                                アカウント作成
                            </Button>

                            {/* Back to Login Link */}
                            <div className="text-center pt-2">
                                <span className="text-gray-500 text-sm">すでにアカウントをお持ちですか？ </span>
                                <Button
                                    type="button"
                                    onClick={() => navigate('/login')}
                                    variant="ghost" className={`${AUTH_BUTTON.link} max-sm:min-h-11`}
                                >
                                    ログイン
                                </Button>
                            </div>

                        </form>
                    </motion.div>
                </div>
            </main>

            {/* Modals */}
            <Modal isOpen={isTermsOpen} onClose={() => setIsTermsOpen(false)} title="利用規約">
                <p>ここに利用規約の全文が表示されます。</p>
                <p className="mt-2 text-gray-400">（ダミーテキスト：当サービスを利用するには...）</p>
                <p className="mt-2 text-gray-400">Lorem ipsum dolor sit amet, consectetur adipiscing elit...</p>
            </Modal>
            
            <Modal isOpen={isPrivacyOpen} onClose={() => setIsPrivacyOpen(false)} title="プライバシーポリシー">
                <p>ここにプライバシーポリシーの全文が表示されます。</p>
                <p className="mt-2 text-gray-400">（ダミーテキスト：当サービスは個人情報を適切に...）</p>
                <p className="mt-2 text-gray-400">Lorem ipsum dolor sit amet, consectetur adipiscing elit...</p>
            </Modal>

            {/* Confirmation Modal */}
            {isConfirmOpen && pendingData && (
                <Dialog
                    title="アカウント作成の確認"
                    titleClassName="mb-6 text-center"
                    className="max-w-md"
                    onClose={() => setIsConfirmOpen(false)}
                    isCloseDisabled={isRegistering}
                >
                    <div className="space-y-4 text-sm text-gray-700">
                        <div className="border-b pb-2">
                            <p className="text-xs text-gray-500 mb-1">お名前</p>
                            <p className="font-semibold text-lg">{pendingData.name}</p>
                        </div>
                        <div className="border-b pb-2">
                            <p className="text-xs text-gray-500 mb-1">メールアドレス</p>
                            <p className="font-semibold text-lg">{pendingData.email}</p>
                        </div>
                        <div className="border-b pb-2">
                            <p className="text-xs text-gray-500 mb-1">パスワード</p>
                            {/* Display Password explicitly in confirmation */}
                            <p className="font-semibold text-lg tracking-widest">{pendingData.password}</p>
                        </div>
                    </div>

                    <p className="mt-6 text-xs text-red-700 text-center">
                        ※内容に間違いがないかご確認ください
                    </p>

                    <div className="mt-6 flex flex-col space-y-3">
                        <Button type="button"
                            onClick={handleFinalSubmit} disabled={isRegistering}
                            variant="ghost" className={AUTH_BUTTON.primary}
                        >
                            {isRegistering ? '作成中...' : 'この内容でアカウントを作成する'}
                        </Button>
                        <Button type="button"
                            onClick={() => setIsConfirmOpen(false)} disabled={isRegistering}
                            variant="ghost" className={AUTH_BUTTON.secondary}
                        >
                            キャンセル
                        </Button>
                    </div>
                </Dialog>
            )}
        </div>
    );
};

type DialogProps = {
    title: string;
    titleClassName?: string;
    className?: string;
    onClose: () => void;
    isCloseDisabled?: boolean;
    children: React.ReactNode;
};

/** 画面に重ねる枠。フォーカスを中にとどめ、× か Esc キーで閉じる。 */
const Dialog: React.FC<DialogProps> = ({ title, titleClassName = '', className = '', onClose, isCloseDisabled = false, children }) => {
    const titleId = useId();
    return (
        <div
            className="fixed inset-0 z-modal flex items-center justify-center bg-black/50 px-4"
            onKeyDown={(e) => { if (e.key === 'Escape' && !isCloseDisabled) onClose(); }}
        >
            <FocusLock returnFocus className="flex w-full justify-center">
                <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={`relative w-full rounded-lg bg-white p-6 shadow-2xl ${className}`}>
                    <Button
                        type="button"
                        variant="ghost"
                        className="absolute top-1.5 right-1.5 size-11 border-0 text-gray-500 hover:bg-transparent hover:text-black"
                        onClick={onClose}
                        disabled={isCloseDisabled}
                        aria-label="閉じる"
                    >
                        <X className="size-5" aria-hidden="true" />
                    </Button>
                    <h3 id={titleId} className={`text-xl font-bold ${titleClassName}`}>{title}</h3>
                    {children}
                </div>
            </FocusLock>
        </div>
    );
};

const Modal: React.FC<{ isOpen: boolean; onClose: () => void; title: string; children: React.ReactNode }> = ({ isOpen, onClose, title, children }) => {
    if (!isOpen) return null;
    return (
        <Dialog title={title} titleClassName="mb-4" className="max-w-lg" onClose={onClose}>
            <div className="text-sm text-gray-700 max-h-60 overflow-y-auto">
                {children}
            </div>
            <div className="mt-6 flex justify-end">
                <Button type="button" variant="ghost" className={`${AUTH_BUTTON.primary} w-auto py-2.5 font-normal shadow-none`} onClick={onClose}>
                    閉じる
                </Button>
            </div>
        </Dialog>
    );
};

export default SignupPage;
