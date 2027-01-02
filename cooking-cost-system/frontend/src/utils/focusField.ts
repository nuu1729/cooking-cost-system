/** 入力欄を画面の中央に出してフォーカスする。スマートフォンで、画面の外のエラーに気づけるようにする */
export const focusField = (id: string) => {
    const field = document.getElementById(id);
    field?.scrollIntoView?.({ block: 'center' });
    field?.focus({ preventScroll: true });
};
