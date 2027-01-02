import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import FocusLock from 'react-focus-lock';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { accountStore, AccountInfo } from '../../stores/accountStore';
import AccountIcon from '../../components/features/AccountIcon';
import { authApi, userApi } from '../../api';
import { shrinkBackground, shrinkIcon } from '../../utils/image';
import { validateNewPassword } from '../../utils/password';
import { toBackendUrl } from '../../utils/url';
import './AccountPage.scss';

// 送信前に縮小するので、スマホの写真をそのまま選べる大きさにしている
const MAX_FILE_SIZE_MB = 20;

// スマートフォンでは 16px にする（16px 未満だと、iOS が入力時に画面を拡大するため）
const INPUT_CLASS =
    'h-auto border-[#ccc] px-3.5 py-2.5 text-base md:text-[0.95rem] text-[#333] max-sm:placeholder:text-[0.8rem] ' +
    'focus-visible:border-[#666] focus-visible:ring-2 focus-visible:ring-[#666]/20';
const LABEL_CLASS = 'text-[0.88rem] leading-normal text-[#444]';

// ボタンはすべて variant="ghost" に重ねて使う
const BUTTON_BASE = 'h-auto px-7 py-2.5 text-[0.92rem] font-semibold';
const BUTTON_CLASS = {
    primary: `${BUTTON_BASE} border-0 bg-[#444] text-white hover:bg-[#222] hover:text-white`,
    logout: `${BUTTON_BASE} border-[#bbb] text-[#666] hover:border-[#888] hover:bg-[#f5f5f5] hover:text-[#333]`,
    back: `${BUTTON_BASE} border-[#bbb] text-[#444] hover:border-[#666] hover:bg-[#f0f0f0] hover:text-[#222]`,
    danger: 'mt-3 h-auto border-[#c62828] px-5 py-[7px] text-[0.86rem] font-semibold text-[#c62828] hover:bg-[#fdecea] hover:text-[#c62828] max-sm:min-h-11',
};

/** role="button" の要素を、ボタンと同じく Enter と Space で押せるようにする */
const onPressKey = (action: () => void) => (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); // Space による画面のスクロールを防ぐ
    action();
};

const AccountPage: React.FC = () => {
    const [account, setAccount] = useState<AccountInfo>(accountStore.get());
    const [editDisplayName, setEditDisplayName] = useState(accountStore.get().displayName);
    const [editEmail, setEditEmail] = useState(accountStore.get().email);
    const [previewUrl, setPreviewUrl] = useState<string | null>(accountStore.get().iconUrl);
    const [iconFile, setIconFile] = useState<File | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [showSaveModal, setShowSaveModal] = useState(false);
    // account.emailVerified（accountStore由来）とは別管理: これは「今回の保存操作で
    // メールアドレスが変わり再確認が必要になったか」だけを示す、保存完了モーダル専用の
    // フラグ。ページを開いた時点で既に未確認だったかどうかは account.emailVerified 側を見る。
    const [emailUnverified, setEmailUnverified] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const handler = (e: Event) => {
            const custom = e as CustomEvent<AccountInfo>;
            setAccount(custom.detail);
            setEditDisplayName(custom.detail.displayName);
            setEditEmail(custom.detail.email);
            setPreviewUrl(custom.detail.iconUrl);
            setBgPreviewUrl(custom.detail.homeBgUrl);
        };
        window.addEventListener('account-updated', handler);
        return () => window.removeEventListener('account-updated', handler);
    }, []);

    /** 画像ファイルをプレビュー表示してアップロード用に保持 */
    const loadFile = useCallback((file: File) => {
        setErrorMsg('');
        if (!file.type.startsWith('image/')) {
            setErrorMsg('画像ファイル（PNG / JPG / GIF / WebP）を選択してください。');
            return;
        }
        if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
            setErrorMsg(`ファイルサイズが大きすぎます（最大 ${MAX_FILE_SIZE_MB}MB）。`);
            return;
        }
        setIconFile(file);
        const reader = new FileReader();
        reader.onload = (ev) => setPreviewUrl(ev.target?.result as string);
        reader.readAsDataURL(file);
    }, []);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) loadFile(file);
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) loadFile(file);
    };

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(true);
    };
    const handleDragLeave = () => setIsDragging(false);

    const handleClearIcon = () => {
        setPreviewUrl(null);
        setIconFile(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    // ─── ホーム背景画像 ───────────────────────────────────────────
    const [bgPreviewUrl, setBgPreviewUrl] = useState<string | null>(accountStore.get().homeBgUrl);
    const [bgFile, setBgFile] = useState<File | null>(null);
    const [isBgDragging, setIsBgDragging] = useState(false);
    const [bgErrorMsg, setBgErrorMsg] = useState('');
    const bgFileInputRef = useRef<HTMLInputElement>(null);

    const loadBgFile = useCallback((file: File) => {
        setBgErrorMsg('');
        if (!file.type.startsWith('image/')) {
            setBgErrorMsg('画像ファイル（PNG / JPG / GIF / WebP）を選択してください。');
            return;
        }
        if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
            setBgErrorMsg(`ファイルサイズが大きすぎます（最大 ${MAX_FILE_SIZE_MB}MB）。`);
            return;
        }
        setBgFile(file);
        const reader = new FileReader();
        reader.onload = (ev) => setBgPreviewUrl(ev.target?.result as string);
        reader.readAsDataURL(file);
    }, []);

    const handleBgFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) loadBgFile(file);
    };

    const handleBgDrop = (e: React.DragEvent) => {
        e.preventDefault();
        setIsBgDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) loadBgFile(file);
    };

    const handleBgDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        setIsBgDragging(true);
    };
    const handleBgDragLeave = () => setIsBgDragging(false);

    const handleClearBg = () => {
        setBgPreviewUrl(null);
        setBgFile(null);
        if (bgFileInputRef.current) bgFileInputRef.current.value = '';
    };
    // ─────────────────────────────────────────────────────────────

    // ─── パスワード変更 ───────────────────────────────────────────
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmNewPassword, setConfirmNewPassword] = useState('');
    const [showPasswords, setShowPasswords] = useState(false);
    const [passwordErrorMsg, setPasswordErrorMsg] = useState('');
    // 現在のパスワードはブラウザが自動で入力することがあるため、判定に含めない
    const changesPassword = newPassword !== '' || confirmNewPassword !== '';
    const [isSaving, setIsSaving] = useState(false);
    const changesEmail = editEmail.trim() !== '' && editEmail.trim() !== account.email;

    const navigate = useNavigate();

    const handleLogout = async () => {
        try {
            await authApi.logout();
        } catch { /* logout は失敗しても後続処理を継続する */ }
        localStorage.removeItem('authToken');
        accountStore.clear();
        navigate('/login');
    };

    const handleSave = async () => {
        setIsSaving(true);
        try {
            await save();
        } finally {
            setIsSaving(false);
        }
    };

    const save = async () => {
        setErrorMsg('');
        setPasswordErrorMsg('');
        if (changesPassword) {
            const message = validateNewPassword(currentPassword, newPassword, confirmNewPassword);
            if (message) {
                setPasswordErrorMsg(message);
                return;
            }
        }

        try {
            // プロフィール更新（username / email）
            const res = await authApi.updateProfile({
                username: editDisplayName.trim(),
                email: editEmail.trim(),
            });
            if (res.success && res.data) {
                const u = res.data as any;
                accountStore.updateProfile(u.username, u.email, u.email_verified);
                setEmailUnverified(u.email_verified === false);
            }
        } catch (err: any) {
            setErrorMsg(err?.response?.data?.message || 'プロフィールの保存に失敗しました。');
            return;
        }

        if (changesPassword) {
            try {
                const res = await userApi.updatePassword(currentPassword, newPassword);
                if (res.data?.token) localStorage.setItem('authToken', res.data.token);
            } catch (err: any) {
                setPasswordErrorMsg(err?.response?.data?.message || 'パスワードの変更に失敗しました。');
                return;
            }
            // このあとの画像の保存に失敗して押し直しても、もう一度変更しないようにする
            setCurrentPassword('');
            setNewPassword('');
            setConfirmNewPassword('');
        }

        // アイコン画像のアップロード
        if (iconFile) {
            try {
                const res = await authApi.uploadIcon(await shrinkIcon(iconFile));
                if (res.success && res.data) {
                    accountStore.updateIconUrl(toBackendUrl(res.data.icon_url));
                }
            } catch {
                setErrorMsg('アイコン画像のアップロードに失敗しました。');
                return;
            }
        } else if (previewUrl === null && accountStore.get().iconUrl !== null) {
            // クリアされた場合はサーバーからも削除
            await authApi.deleteIcon().catch(() => {});
            accountStore.updateIconUrl(null);
        }

        // 背景画像のアップロード
        if (bgFile) {
            try {
                const res = await authApi.uploadHomeBg(await shrinkBackground(bgFile));
                if (res.success && res.data) {
                    accountStore.updateHomeBgUrl(toBackendUrl(res.data.home_bg_url));
                }
            } catch {
                setErrorMsg('背景画像のアップロードに失敗しました。');
                return;
            }
        } else if (bgPreviewUrl === null && accountStore.get().homeBgUrl !== null) {
            await authApi.deleteHomeBg().catch(() => {});
            accountStore.updateHomeBgUrl(null);
        }

        setAccount(accountStore.get());
        setShowSaveModal(true);
    };

    // モーダル表示後、一定時間で自動的にホーム画面へ遷移
    // メールアドレス変更で再確認が必要になった場合は、案内を読む時間を確保するため自動遷移しない
    useEffect(() => {
        if (!showSaveModal || emailUnverified) return;

        const timer = setTimeout(() => {
            navigate('/');
        }, 2000); // 2秒後に遷移

        return () => clearTimeout(timer);
    }, [showSaveModal, emailUnverified, navigate]);

    return (
        <div className="account-page">
            <div className="account-card">
                <h1 className="account-card__title">アカウント情報</h1>

                {!account.emailVerified && (
                    <p className="account-card__error" role="alert" style={{ marginBottom: '16px' }}>
                        メールアドレスの確認が終わっていません。ログアウトすると、管理者の確認が終わるまでログインできません。
                    </p>
                )}

                <div className="account-body">

                    {/* ── 左列：アカウントアイコン ＋ 基本情報 ── */}
                    <div className="account-body__col">

                        {/* アカウントアイコン */}
                        <section className="account-section">
                            <h2 className="account-card__section-title">アカウントアイコン</h2>

                            <div className="account-icon-preview">
                                <div className="account-icon-preview__circle">
                                    {previewUrl ? (
                                        <img src={previewUrl} alt="プレビュー" />
                                    ) : (
                                        <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-label="アイコン未設定">
                                            <path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z" />
                                        </svg>
                                    )}
                                </div>
                                <div className="account-icon-preview__sample">
                                    <span className="account-icon-preview__sample-label">ヘッダー表示サイズ</span>
                                    <AccountIcon size={40} />
                                </div>
                            </div>

                            <div
                                className={`account-upload-zone ${isDragging ? 'account-upload-zone--dragging' : ''}`}
                                onClick={() => fileInputRef.current?.click()}
                                onDrop={handleDrop}
                                onDragOver={handleDragOver}
                                onDragLeave={handleDragLeave}
                                role="button"
                                tabIndex={0}
                                onKeyDown={onPressKey(() => fileInputRef.current?.click())}
                                aria-label="アイコン画像をアップロード"
                            >
                                <svg className="account-upload-zone__icon" viewBox="0 0 24 24">
                                    <path d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z" />
                                </svg>
                                <p className="account-upload-zone__text">クリックまたはドラッグ＆ドロップ</p>
                                <p className="account-upload-zone__hint">正方形推奨（PNG/JPG/GIF/WebP、最大 {MAX_FILE_SIZE_MB}MB）</p>
                            </div>
                            <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }}
                                onChange={handleFileChange} id="account-icon-input" />

                            {errorMsg && <p className="account-card__error" role="alert">{errorMsg}</p>}
                            {previewUrl && (
                                <Button variant="ghost" className={BUTTON_CLASS.danger} onClick={handleClearIcon} type="button">
                                    アイコンを削除
                                </Button>
                            )}
                        </section>

                        {/* 基本情報 */}
                        <section className="account-section">
                            <h2 className="account-card__section-title">基本情報</h2>
                            <div className="account-form">
                                <div className="account-form__group">
                                    <Label className={LABEL_CLASS} htmlFor="account-display-name">表示名</Label>
                                    <Input
                                        id="account-display-name"
                                        type="text"
                                        className={INPUT_CLASS}
                                        value={editDisplayName}
                                        onChange={(e) => setEditDisplayName(e.target.value)}
                                        placeholder="例：山田 太郎"
                                        maxLength={50}
                                    />
                                </div>
                                <div className="account-form__group">
                                    <Label className={LABEL_CLASS} htmlFor="account-email">メールアドレス</Label>
                                    <Input
                                        id="account-email"
                                        type="email"
                                        className={INPUT_CLASS}
                                        value={editEmail}
                                        onChange={(e) => setEditEmail(e.target.value)}
                                        placeholder="例：taro@example.com"
                                        aria-describedby={changesEmail ? 'account-email-warning' : undefined}
                                    />
                                    {changesEmail && (
                                        <p id="account-email-warning" role="status" className="m-0 rounded border border-amber-300 bg-amber-100 p-2 text-xs text-amber-900">
                                            メールアドレスを変えると、ログアウトしたあと、管理者の確認が終わるまでログインできません。
                                        </p>
                                    )}
                                </div>
                            </div>
                        </section>

                    </div>{/* ／左列 */}

                    {/* ── 右列：ホーム画面の背景画像 ── */}
                    <div className="account-body__col">
                        <section className="account-section">
                            <h2 className="account-card__section-title">ホーム画面の背景画像</h2>

                            <div className="account-bg-preview">
                                <div className="account-bg-preview__frame">
                                    {bgPreviewUrl ? (
                                        <img src={bgPreviewUrl} alt="ホーム背景プレビュー" />
                                    ) : (
                                        <div style={{
                                            width: '100%',
                                            height: '100%',
                                            background: 'linear-gradient(135deg, #f3f4f6, #d1d5db, #9ca3af)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            color: '#6b7280',
                                            fontSize: '13px',
                                        }}>
                                            未設定
                                        </div>
                                    )}
                                </div>
                                <p className="account-bg-preview__caption">
                                    {bgPreviewUrl ? '登録済みの画像' : '未設定（グラデーション表示）'}
                                </p>
                            </div>

                            <div
                                className={`account-upload-zone ${isBgDragging ? 'account-upload-zone--dragging' : ''}`}
                                onClick={() => bgFileInputRef.current?.click()}
                                onDrop={handleBgDrop}
                                onDragOver={handleBgDragOver}
                                onDragLeave={handleBgDragLeave}
                                role="button"
                                tabIndex={0}
                                onKeyDown={onPressKey(() => bgFileInputRef.current?.click())}
                                aria-label="ホーム背景画像をアップロード"
                            >
                                <svg className="account-upload-zone__icon" viewBox="0 0 24 24">
                                    <path d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z" />
                                </svg>
                                <p className="account-upload-zone__text">クリックまたはドラッグ＆ドロップ</p>
                                <p className="account-upload-zone__hint">横長画像推奨（PNG/JPG/GIF/WebP、最大 {MAX_FILE_SIZE_MB}MB）</p>
                            </div>
                            <input ref={bgFileInputRef} type="file" accept="image/*" style={{ display: 'none' }}
                                onChange={handleBgFileChange} id="account-bg-input" />

                            {bgErrorMsg && <p className="account-card__error" role="alert">{bgErrorMsg}</p>}
                            {bgPreviewUrl && (
                                <Button variant="ghost" className={BUTTON_CLASS.danger} onClick={handleClearBg} type="button">
                                    背景画像を削除（デフォルトに戻す）
                                </Button>
                            )}
                        </section>

                        {/* パスワード変更 */}
                        <section className="account-section">
                            <h2 className="account-card__section-title">パスワード変更（変更する場合のみ入力）</h2>
                            <div className="account-form">
                                {/* パスワード管理アプリが、どのアカウントのパスワードかを判別するため */}
                                <input type="text" autoComplete="username" value={account.email} readOnly hidden />
                                {([
                                    ['account-current-password', '現在のパスワード', currentPassword, setCurrentPassword, 'current-password', undefined],
                                    ['account-new-password', '新しいパスワード', newPassword, setNewPassword, 'new-password', '8文字以上（大文字・小文字・数字を含む）'],
                                    ['account-confirm-password', '新しいパスワード（確認）', confirmNewPassword, setConfirmNewPassword, 'new-password', undefined],
                                ] as const).map(([id, label, value, setValue, autoComplete, placeholder]) => (
                                    <div className="account-form__group" key={id}>
                                        <Label className={LABEL_CLASS} htmlFor={id}>{label}</Label>
                                        <Input
                                            id={id}
                                            type={showPasswords ? 'text' : 'password'}
                                            className={INPUT_CLASS}
                                            value={value}
                                            onChange={(e) => setValue(e.target.value)}
                                            autoComplete={autoComplete}
                                            autoCapitalize="none"
                                            placeholder={placeholder}
                                        />
                                    </div>
                                ))}
                                <label className="account-form__checkbox">
                                    <input type="checkbox" checked={showPasswords} onChange={(e) => setShowPasswords(e.target.checked)} />
                                    パスワードを表示
                                </label>
                            </div>
                            {passwordErrorMsg && <p className="account-card__error" role="alert">{passwordErrorMsg}</p>}
                        </section>
                    </div>{/* ／右列 */}

                    {/* ── フッター：ログアウト（左）/ 戻る（中央）/ 保存（右） ── */}
                    <div className="account-body__footer">
                        <Button variant="ghost" className={BUTTON_CLASS.logout} onClick={handleLogout} type="button">
                            ログアウト
                        </Button>
                        <Button variant="ghost" className={BUTTON_CLASS.back} onClick={() => navigate(-1)} type="button">
                            戻る
                        </Button>
                        <Button variant="ghost" className={BUTTON_CLASS.primary} onClick={handleSave} disabled={isSaving} type="button">
                            {isSaving ? '保存中...' : '保存する'}
                        </Button>
                    </div>

                </div>{/* ／account-body */}
            </div>

            {/* 保存完了モーダル */}
            {showSaveModal && (
                emailUnverified ? (
                    <div className="account-modal-overlay">
                        <FocusLock returnFocus>
                            <div className="account-modal" role="dialog" aria-modal="true" aria-labelledby="account-saved-title">
                                <p id="account-saved-title" className="account-modal__text">保存しました。</p>
                                <p className="account-modal__text">
                                    メールアドレスを変更したことを、管理者に伝えてください。ログアウトすると、管理者の確認が終わるまでログインできません。
                                </p>
                                <Button variant="ghost" className={BUTTON_CLASS.primary} onClick={() => navigate('/')} type="button">
                                    閉じる
                                </Button>
                            </div>
                        </FocusLock>
                    </div>
                ) : (
                    <div className="account-modal-overlay" onClick={() => navigate('/')} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navigate('/')}>
                        <div className="account-modal">
                            <p className="account-modal__text">保存しました。</p>
                        </div>
                    </div>
                )
            )}
        </div>
    );
};

export default AccountPage;
