/** 新しいパスワードの条件（サーバー側の _validate_password と同じ）を確かめ、問題があればメッセージを返す */
export const validateNewPassword = (current: string, next: string, confirm: string): string | null => {
    if (!current) return '現在のパスワードを入力してください';
    if (next.length < 8) return 'パスワードは8文字以上で入力してください';
    if (new TextEncoder().encode(next).length > 72) return 'パスワードが長すぎます（半角72文字まで）';
    if (!/[a-z]/.test(next)) return 'パスワードに小文字英字を含めてください';
    if (!/[A-Z]/.test(next)) return 'パスワードに大文字英字を含めてください';
    if (!/[0-9]/.test(next)) return 'パスワードに数字を含めてください';
    if (next !== confirm) return 'パスワードが一致しません';
    return null;
};
