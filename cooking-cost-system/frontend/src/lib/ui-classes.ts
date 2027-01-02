/**
 * 画面をまたいで使い回す Button / Input のスタイル定義。
 *
 * shadcn/ui の Button/Input は既定サイズが小さめ（h-8）なため、
 * マスタ管理系画面の大きめCTAのように「複数画面で同じ見た目を揃えたい」
 * ものはここに集約する。個別画面でしか使わないクラスは各画面に置くこと。
 *
 * Button 系は **クラス文字列を直接 export せず、`variant` とセットで返す
 * ファクトリ関数だけを export している**。
 * これらのクラスは `variant="ghost"` と組み合わせる前提で書かれており、
 * 別の variant と組み合わせると二重にスタイルが当たるため、
 * 呼び出し側が variant を選べないようにして誤用を防ぐ。
 *
 * なぜ ghost 前提か:
 * - ghost は背景色も文字色も持たない（hover 時のみ効く）ので、
 *   既定 variant の bg-primary / text-primary-foreground と競合しない
 * - ghost が持つ hover:bg-muted / hover:text-foreground は、
 *   各クラス側の hover:bg-* / hover:text-* で打ち消している
 *   （打ち消しを忘れるとホバー時だけ配色が変わる）
 * - secondary は使わない: --color-secondary は oklch(0.97 0 0) で、
 *   本画面群が使う gray-100 とは別の灰色になるため
 */

/**
 * ファクトリが返す Button props。`{...}` で展開して使う。
 *
 * `type: 'button'` を含めているのは、`Button` の実体が `<button>` で
 * type 省略時の既定が `"submit"` になるため。
 * これらのCTAはフォーム送信ボタンではないので、呼び出し側の書き忘れで
 * `<form>` 内から意図せず送信されることを防ぐ。
 *
 * ⚠ **スプレッドは属性リストの最後に置くこと。**
 * JSX は後に書かれた props が勝つため、
 * `<Button {...masterCta(...)} variant="secondary">` のように
 * スプレッドより後ろに variant を書くと ghost 前提が壊れる
 * （`<Button variant="secondary" {...masterCta(...)}>` の順なら ghost が勝つ）。
 * 型では防げないため、この規約を守ること。
 */
type MasterButtonProps = { variant: 'ghost'; type: 'button'; className: string };

/** クラス片を空要素を除いて連結する。 */
const join = (...parts: string[]) => parts.filter(Boolean).join(' ');

/**
 * マスタ管理系画面（stores / genres など）の縦積みCTAボタン。
 *
 * h-auto: shadcn Button 既定の h-8 を解除し、py-4 でボタン高を決めるため。
 * 文字色は利用箇所すべてが白なので text-white / hover:text-white を含める
 * （hover 側は ghost の hover:text-foreground を打ち消すために必須）。
 * 背景色は画面ごとに異なるため引数で受け取る。
 */
const MASTER_CTA_BASE =
    'w-full h-auto py-4 rounded-2xl text-lg font-bold shadow transition-all text-white hover:text-white';

/** 上記CTAの下に置く副次ボタン（キャンセル等）。 */
const MASTER_CTA_SECONDARY =
    'w-full h-auto py-3 rounded-2xl bg-gray-100 text-gray-600 font-medium hover:bg-gray-200 hover:text-gray-600 transition-all';

/**
 * マスタ管理系画面の削除確認ダイアログ内のボタン（危険操作 / キャンセル）。
 *
 * MASTER_CTA_* とは別にしている。見た目が近いが、ダイアログ内は
 * text-lg と shadow を持たないため MASTER_CTA_BASE を流用すると
 * 文字サイズと影が変わってしまうため。
 */
const MASTER_DIALOG_CTA_DANGER =
    'w-full h-auto py-4 rounded-2xl bg-red-500 text-white font-bold hover:bg-red-600 hover:text-white transition-all';

const MASTER_DIALOG_CTA_CANCEL =
    'w-full h-auto py-4 rounded-2xl bg-gray-100 text-gray-600 font-bold hover:bg-gray-200 hover:text-gray-600 transition-all';

/**
 * 縦積みCTA。背景色は画面ごとに異なるため引数で渡す。
 * 例: masterCta('bg-[#f97316] hover:bg-orange-600')
 */
export const masterCta = (colorClasses: string, extraClasses = ''): MasterButtonProps => ({
    variant: 'ghost',
    type: 'button',
    className: join(MASTER_CTA_BASE, colorClasses, extraClasses),
});

/** CTA の下に置く副次ボタン（キャンセル等）。 */
export const masterCtaSecondary = (): MasterButtonProps => ({
    variant: 'ghost',
    type: 'button',
    className: MASTER_CTA_SECONDARY,
});

/** 削除確認ダイアログの危険操作ボタン。 */
export const masterDialogCtaDanger = (): MasterButtonProps => ({
    variant: 'ghost',
    type: 'button',
    className: MASTER_DIALOG_CTA_DANGER,
});

/** 削除確認ダイアログのキャンセルボタン。 */
export const masterDialogCtaCancel = (): MasterButtonProps => ({
    variant: 'ghost',
    type: 'button',
    className: MASTER_DIALOG_CTA_CANCEL,
});

/**
 * テキスト入力の共通コア。
 *
 * 画面によって異なる「幅・padding・フォーカス表現」は含めず、
 * 全画面で揃えたい部分（背景・角丸・枠線の初期値・文字サイズ）だけを持つ。
 * 実際に使うのは下の masterInput / formInput。
 *
 * md:text-lg を明示している理由:
 * tailwind-merge は修飾子（`md:` など）ごとに別グループとして競合解決するため、
 * 修飾子なしの `text-lg` は shadcn Input 既定の `md:text-sm` とは競合せず
 * 両方が残る。結果 md 以上では CSS の詳細度で `md:text-sm` が効いて文字が縮む。
 * 同じ修飾子を持つ `md:text-lg` を書くことで初めて上書きできる
 * （Input は `cn(基底クラス, className)` の順なので className 側が勝つ）。
 *
 */
const INPUT_CORE =
    'h-auto bg-[#f0f0f0] border-2 border-transparent rounded-2xl text-lg md:text-lg transition-all';

/**
 * マスタ管理系画面（stores / genres）のテキスト入力。padding は px-5。
 *
 * `focus-visible:border-transparent` は意図的な指定で、
 * shadcn Input 基底の `focus-visible:border-ring` を打ち消している。
 * （`border-transparent` と `focus-visible:border-transparent` は
 * tailwind-merge では別グループ扱いなので、基底値と同値でも打ち消しに必要。）
 * これによりフォーカス表現を「枠線＋リング」の二重ではなく、
 * focusClasses で渡す単色リングだけに統一している
 * （移行前のデザインが outline-none + 単色リングだったのを踏襲）。
 *
 * 例: masterInput('focus-visible:ring-2 focus-visible:ring-orange-400')
 */
export const masterInput = (focusClasses: string, extraClasses = '') =>
    join(INPUT_CORE, 'px-5 py-4 focus-visible:border-transparent', focusClasses, extraClasses);

/**
 * 食材フォーム系画面（add / edit / search）のテキスト入力。
 * マスタ管理系より padding が広く（px-6）、既定で幅いっぱい。
 *
 * フォーカス表現は画面ごとに異なる（search は枠線+淡いリング、
 * edit は枠線なし+濃いリング）ため focusClasses で丸ごと受け取る。
 *
 * 例: formInput('focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-emerald-500',
 *               'aria-invalid:bg-red-50')
 */
export const formInput = (focusClasses: string, extraClasses = '') =>
    join(INPUT_CORE, 'w-full px-6 py-4', focusClasses, extraClasses);

/**
 * 仕込み・お品の登録画面（prep / dish）で共通のスタイル。
 * 配置は各画面の SCSS（prep.scss / dish.scss）が持ち、ここでは部品の見た目だけを決める。
 */
export const RECIPE_LABEL = 'text-[0.95rem] leading-normal font-bold tracking-[0.01em]';

export const RECIPE_ERROR = 'mt-0.5 text-xs font-semibold text-red-700';

/** 例: recipeInput('text-right') */
export const recipeInput = (extraClasses = '') =>
    join(
        'h-auto rounded-[9px] border-2 border-transparent bg-[#efefef] px-4 py-3 text-[1.05rem] md:text-[1.05rem] text-[#2d2d2d] transition-all',
        'placeholder:text-[0.95rem] placeholder:text-[#c4c4c4]',
        'focus-visible:border-[#4ecb9e] focus-visible:bg-white focus-visible:ring-4 focus-visible:ring-[#4ecb9e]/14',
        'aria-invalid:border-[#e87c6a] aria-invalid:bg-[#fff6f5] aria-invalid:ring-0',
        extraClasses,
    );

const recipeButton = (className: string): MasterButtonProps => ({ variant: 'ghost', type: 'button', className });

/** カード内のアイコンボタン。スマートフォンでは押しやすいよう 44px にする。 */
const RECIPE_ICON_BUTTON = 'size-[26px] rounded-[6px] border-0 p-0 hover:scale-105 max-sm:size-11';

/** MASTER_* と同じく、`<Button {...RECIPE_BUTTON.add}>` のように属性の最後で展開して使う。 */
export const RECIPE_BUTTON = {
    add: recipeButton(join(
        'mt-[0.2rem] h-auto w-full rounded-[11px] border-0 bg-[#4ecb9e] p-4 text-[1.15rem] leading-normal font-extrabold tracking-[0.01em] whitespace-pre-line text-white',
        'shadow-[0_3px_10px_rgba(78,203,158,0.38)] hover:-translate-y-px hover:bg-[#3aad87] hover:text-white hover:shadow-[0_5px_16px_rgba(78,203,158,0.45)]',
        'disabled:opacity-35 disabled:shadow-none',
    )),
    cancelEdit: recipeButton('h-auto w-full border-0 p-[0.2rem] text-[0.8rem] font-normal text-[#666] underline hover:bg-transparent hover:text-[#2d2d2d] max-sm:min-h-11'),
    editItem: recipeButton(join(RECIPE_ICON_BUTTON, 'bg-[#d4efdf] hover:bg-[#aedfc5]')),
    deleteItem: recipeButton(join(RECIPE_ICON_BUTTON, 'bg-[#fde0da] hover:bg-[#f9c0b0]')),
    confirm: recipeButton(join(
        'h-auto rounded-[10px] border-0 bg-[#2d2d2d] px-7 py-[0.7rem] text-[1.15rem] font-extrabold tracking-[0.01em] text-white',
        'shadow-[0_3px_10px_rgba(0,0,0,0.22)] hover:-translate-y-px hover:bg-[#111] hover:text-white hover:shadow-[0_5px_16px_rgba(0,0,0,0.28)]',
        'disabled:opacity-35 disabled:shadow-none',
    )),
    // 44px の範囲を押せるようにしつつ、負の余白で見出しの高さを保つ
    dialogClose: recipeButton('-my-2.5 -mr-3 size-11 border-0 text-[#666] hover:bg-transparent hover:text-[#2d2d2d]'),
    dialogCancel: recipeButton('h-auto flex-1 rounded-[10px] border-2 border-[#ddd] bg-white p-[0.8rem] text-[0.95rem] font-bold text-[#666] hover:bg-[#f4f4f4] hover:text-[#666]'),
    dialogSubmit: recipeButton(join(
        'h-auto flex-[1.5] rounded-[10px] border-0 bg-[#4ecb9e] p-[0.8rem] text-[0.95rem] font-extrabold text-white',
        'shadow-[0_3px_10px_rgba(78,203,158,0.4)] hover:-translate-y-px hover:bg-[#3aad87] hover:text-white',
        'disabled:bg-[#c0c0c0] disabled:opacity-100 disabled:shadow-none',
    )),
};

/**
 * ログイン前の画面（signup / login / verify-email）のボタン。`variant="ghost"` に重ねて使う。
 * type="submit" のボタンがあるため、RECIPE_BUTTON と違ってクラスだけを持つ。
 */
export const AUTH_BUTTON = {
    primary: 'h-auto w-full border-0 bg-[#1E90FF] px-4 py-3 text-base font-bold text-white shadow-md hover:bg-blue-600 hover:text-white',
    secondary: 'h-auto w-full border-0 bg-gray-200 px-4 py-3 text-base font-bold text-gray-700 hover:bg-gray-300 hover:text-gray-700',
    link: 'h-auto border-0 p-0 font-bold text-[#1E90FF] hover:bg-transparent hover:text-[#1E90FF] hover:underline',
};
