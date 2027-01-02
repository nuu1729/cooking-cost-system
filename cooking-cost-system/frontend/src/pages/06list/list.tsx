import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence, useMotionValue, useTransform, animate, PanInfo } from 'framer-motion';
import { Ellipsis, X } from 'lucide-react';
import FocusLock from 'react-focus-lock';
import { toast } from 'react-hot-toast';
import { ingredientApi, prepApi, dishApi, fetchAllPages } from '@/api';
import LoadError from '@/components/common/LoadError';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Ingredient, CompletedFood } from '../../types';
import './list.scss';

type TabType = 'ingredients' | 'preps' | 'dishes';

// 各タブの thead の <th> 数（table-layout: fixed 下で colSpan と揃える必要がある）。
// タブの列を追加・削除する場合は、対応する thead の <tr> と合わせてここも更新すること。
const COLUMN_COUNT: Record<TabType, number> = {
    ingredients: 5, // 食材名・単価・購入先・ジャンル・操作
    preps: 4,       // 仕込み名・単価・使用食材・操作
    dishes: 4,      // お品・合計金額・使用仕込み・操作
};

type CostJudgment = 'warning' | 'danger' | null;

function getDishCostJudgment(item: any): CostJudgment {
    const cost = item.price ?? 0;
    const selling = item.selling_price;
    if (!selling || selling <= 0 || cost <= 0) return null;
    const ratio = cost / selling;
    if (ratio >= 0.50) return 'danger';
    if (ratio >= 0.35) return 'warning';
    return null;
}

// ─── ボタンの見た目（すべて variant="ghost" に重ねて使う） ─────────
const TAB_CLASS =
    'h-auto rounded-[0.75rem] border-0 px-6 py-[0.6rem] text-base font-bold text-[#64748b] hover:bg-transparent hover:text-[#334155] ' +
    'aria-pressed:bg-white aria-pressed:text-[#10b981] aria-pressed:shadow-[0_4px_10px_rgba(0,0,0,0.05)] aria-pressed:hover:bg-white aria-pressed:hover:text-[#10b981] ' +
    'max-sm:min-h-11 max-sm:flex-1 max-sm:px-2 max-sm:text-[0.9rem]';

const NAME_CLASS =
    'h-auto shrink justify-start border-0 p-0 text-left text-base font-bold whitespace-normal text-[#10b981] hover:bg-transparent hover:text-[#10b981] hover:underline';

const ICON_CLASS = 'size-9 rounded-[10px] border-[#e2e8f0] bg-white text-[1.1rem] font-normal';
const EDIT_ICON_CLASS = `${ICON_CLASS} hover:border-[#10b981] hover:bg-[#f0fdf4]`;
const DELETE_ICON_CLASS = `${ICON_CLASS} hover:border-[#ef4444] hover:bg-[#fef2f2]`;

const SWIPE_CLASS =
    'h-auto min-h-11 min-w-11 flex-1 flex-col gap-1 rounded-none border-0 p-0 text-[1.4rem] font-normal text-white hover:text-white active:brightness-90 ' +
    '[&_span]:text-[0.7rem] [&_span]:font-bold [&_span]:tracking-[0.03em]';

const DIALOG_BUTTON_CLASS = 'h-auto flex-1 rounded-[1.25rem] border-0 p-4 text-base font-extrabold';

const TABS: { type: TabType; label: string }[] = [
    { type: 'ingredients', label: '食材' },
    { type: 'preps', label: '仕込み' },
    { type: 'dishes', label: 'お品' },
];

// ─── スワイプカード（モバイル専用） ───────────────────────────────
// 編集・削除は、左へスワイプするか、右端の「⋯」ボタンで開く。
// ボタンは、スワイプできないスクリーンリーダーやキーボードの利用者のためのもの（#164）。
// スワイプで露出するアクションボタン領域の幅（px）
const SWIPE_REVEAL_PX = 120;
// 開閉を切り替えるスワイプ距離の閾値（px）。左スワイプ（負値）で開く・右スワイプ（正値）で閉じる
// の両方向に同じ値を使う。閾値未満の移動は現在の開閉状態を維持する。
const SWIPE_THRESHOLD = 60;

interface SwipeableCardProps {
    itemId: number;
    itemName: string;
    swipeOpenId: number | null;
    setSwipeOpenId: (id: number | null) => void;
    onEdit: () => void;
    onDeleteClick: () => void;
    children: React.ReactNode;
}

// AnimatePresence (mode="popLayout") の直下に置くカスタムコンポーネントは
// ルート要素への ref 転送が必須のため forwardRef で定義する。
// リスト出現/退出アニメーション（layout/initial/animate/exit）もこのラッパーが担い、
// 内側のドラッグ用 motion.div との二重アニメーションを避ける。
const SwipeableCard = React.forwardRef<HTMLDivElement, SwipeableCardProps>(({
    itemId,
    itemName,
    swipeOpenId,
    setSwipeOpenId,
    onEdit,
    onDeleteClick,
    children,
}, ref) => {
    const x = useMotionValue(0);
    // 開いても名前などの文字が画面の外へ出ないよう、カードのずれを打ち消す
    const textX = useTransform(x, (value) => -value);
    const isOpen = swipeOpenId === itemId;
    const toggleRef = useRef<HTMLButtonElement>(null);
    // 「⋯」の上からスワイプしたとき、指を離した時点の click で開閉が逆転するのを防ぐ
    const isDraggingRef = useRef(false);
    const actionsId = `card-actions-${itemId}`;

    // 「⋯」での開閉と、他のカードが開いたときに閉じる動きを反映する
    useEffect(() => {
        animate(x, isOpen ? -SWIPE_REVEAL_PX : 0, { type: 'spring', stiffness: 300, damping: 30 });
    }, [isOpen, x]);

    const handleDragEnd = (_: unknown, info: PanInfo) => {
        // click は dragEnd の直後に発生するため、その後で解除する
        setTimeout(() => { isDraggingRef.current = false; }, 0);
        // info.offset.x は右スワイプが正値・左スワイプが負値。
        // 閾値未満の小さな移動では現在の開閉状態を維持する（指ブレで反転させない）。
        if (isOpen) {
            // 開いた状態 → 右へ SWIPE_THRESHOLD 超スワイプしたときだけ閉じる
            // （閉じない場合は swipeOpenId === itemId のままなので setter は呼ばない）
            const shouldClose = info.offset.x > SWIPE_THRESHOLD;
            animate(x, shouldClose ? 0 : -SWIPE_REVEAL_PX, { type: 'spring', stiffness: 300, damping: 30 });
            if (shouldClose) setSwipeOpenId(null);
        } else {
            // 閉じた状態 → 左へ SWIPE_THRESHOLD 超スワイプしたときだけ開く。
            // 開かない場合も null を設定する：別のカードが開いている状態でこのカードを
            // 軽くドラッグしたとき、タップと同様に開いているカードを閉じるため。
            const shouldOpen = info.offset.x < -SWIPE_THRESHOLD;
            animate(x, shouldOpen ? -SWIPE_REVEAL_PX : 0, { type: 'spring', stiffness: 300, damping: 30 });
            setSwipeOpenId(shouldOpen ? itemId : null);
        }
    };

    return (
        <motion.div
            ref={ref}
            className="swipeable-card-wrapper"
            layout
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            onKeyDown={(e) => {
                if (e.key === 'Escape' && isOpen) {
                    setSwipeOpenId(null);
                    toggleRef.current?.focus();
                }
            }}
        >
            {/* スライドするカード本体 */}
            <motion.div
                className="swipeable-card-content"
                drag="x"
                dragConstraints={{ left: -SWIPE_REVEAL_PX, right: 0 }}
                dragElastic={0.05}
                style={{ x }}
                onDragStart={() => { isDraggingRef.current = true; }}
                onDragEnd={handleDragEnd}
                onClick={(e) => {
                    // 開いているカードのタップはここで閉じて伝播を止める（アクションボタンと同じ扱い）。
                    // 閉じているカードのタップは伝播させ、mobile-card-list 側で他の開いたカードを閉じる。
                    if (isOpen) {
                        e.stopPropagation();
                        setSwipeOpenId(null);
                    }
                }}
            >
                <motion.div className={`card-text ${isOpen ? 'card-text--open' : ''}`} style={{ x: textX }}>
                    {children}
                </motion.div>
                {/* asChild: React 18 では関数コンポーネントの Button に ref を渡せないため、button を直接置く */}
                <Button asChild variant="ghost" className="size-11 text-slate-500">
                    <button
                        ref={toggleRef}
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            if (isDraggingRef.current) return;
                            setSwipeOpenId(isOpen ? null : itemId);
                        }}
                        aria-label={`${itemName}の操作を${isOpen ? '閉じる' : '開く'}`}
                        aria-expanded={isOpen}
                        aria-controls={actionsId}
                    >
                        {isOpen ? <X className="size-5" aria-hidden="true" /> : <Ellipsis className="size-5" aria-hidden="true" />}
                    </button>
                </Button>
            </motion.div>

            {/* 開いたときに現れるアクションボタン。Tab で「⋯」の次に来るよう、カード本体の後に置く */}
            <div id={actionsId} className="swipe-actions" aria-hidden={!isOpen}>
                <Button
                    type="button"
                    variant="ghost"
                    className={`${SWIPE_CLASS} bg-[#10b981] hover:bg-[#10b981]`}
                    onClick={(e) => { e.stopPropagation(); setSwipeOpenId(null); onEdit(); }}
                    tabIndex={isOpen ? 0 : -1}
                    aria-label={`${itemName}を編集`}
                >
                    ✏️<span>編集</span>
                </Button>
                {/* 削除の確認を閉じたときに「⋯」へフォーカスが戻るよう、先に移しておく */}
                <Button
                    type="button"
                    variant="ghost"
                    className={`${SWIPE_CLASS} bg-[#ef4444] hover:bg-[#ef4444]`}
                    onClick={(e) => { e.stopPropagation(); toggleRef.current?.focus(); setSwipeOpenId(null); onDeleteClick(); }}
                    tabIndex={isOpen ? 0 : -1}
                    aria-label={`${itemName}を削除`}
                >
                    🗑️<span>削除</span>
                </Button>
            </div>
        </motion.div>
    );
});
SwipeableCard.displayName = 'SwipeableCard';

// ─── メインコンポーネント ───────────────────────────────────────────
const ListPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();

    const [activeTab, setActiveTab] = useState<TabType>(location.state?.tab || 'ingredients');
    const [searchTerms, setSearchTerms] = useState({ ingredients: '', preps: '', dishes: '' });
    const [ingredients, setIngredients] = useState<Ingredient[]>([]);
    const [preps, setPreps] = useState<any[]>([]);
    const [dishes, setDishes] = useState<CompletedFood[]>([]);
    const [counts, setCounts] = useState({ ingredients: 0, preps: 0, dishes: 0 });
    const [isLoading, setIsLoading] = useState(true);
    const [hasLoadError, setHasLoadError] = useState(false);
    // 入力を続けると前の検索の応答があとから届くことがあるため、最後の検索の結果だけを使う
    const latestRequest = useRef(0);
    const [deleteTarget, setDeleteTarget] = useState<{ type: TabType; item: any } | null>(null);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [swipeOpenId, setSwipeOpenId] = useState<number | null>(null);

    // タブ切り替え時にスワイプ状態をリセット
    useEffect(() => {
        setSwipeOpenId(null);
    }, [activeTab]);

    // 削除に失敗すると「削除する」ボタンが消えるため、フォーカスを「閉じる」へ移す
    useEffect(() => {
        if (deleteError) document.getElementById('delete-dialog-close')?.focus();
    }, [deleteError]);

    const fetchData = useCallback(async () => {
        const request = ++latestRequest.current;
        const isLatest = () => request === latestRequest.current;
        setIsLoading(true);
        setHasLoadError(false);
        try {
            if (activeTab === 'ingredients') {
                const res = await fetchAllPages(page => ingredientApi.getAll({
                    name: searchTerms.ingredients,
                    sortBy: 'name',
                    sortOrder: 'ASC',
                    ...page
                }));
                if (isLatest() && res.success && res.data) {
                    setIngredients(res.data);
                    setCounts(prev => ({ ...prev, ingredients: res.data?.length || 0 }));
                }
            } else if (activeTab === 'preps') {
                const res = await fetchAllPages(page => prepApi.getAll({ name: searchTerms.preps, ...page }));
                if (isLatest() && res.success && res.data) {
                    setPreps(res.data);
                    setCounts(prev => ({ ...prev, preps: res.data?.length || 0 }));
                }
            } else if (activeTab === 'dishes') {
                const res = await fetchAllPages(page => dishApi.getAll({ name: searchTerms.dishes, ...page }));
                if (isLatest() && res.success && res.data) {
                    setDishes(res.data);
                    setCounts(prev => ({ ...prev, dishes: res.data?.length || 0 }));
                }
            }
        } catch (error) {
            console.error(`Failed to fetch ${activeTab}`, error);
            if (isLatest()) setHasLoadError(true);
        } finally {
            if (isLatest()) setIsLoading(false);
        }
    }, [activeTab, searchTerms]);

    useEffect(() => {
        latestRequest.current += 1;
        setIsLoading(true); // 読み込む前に「データがありません」と表示しない
        const timer = setTimeout(fetchData, 300);
        return () => clearTimeout(timer);
    }, [fetchData]);

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setSearchTerms(prev => ({ ...prev, [activeTab]: e.target.value }));
    };

    const handleEdit = (type: TabType, id: number) => {
        if (type === 'ingredients') navigate(`/ingredients/edit?id=${id}`);
        else if (type === 'preps') navigate(`/dishes/prep?id=${id}`);
        else if (type === 'dishes') navigate(`/dishes/large?id=${id}`);
    };

    const handleDeleteClick = (type: TabType, item: any) => {
        setDeleteTarget({ type, item });
        setDeleteError(null);
    };

    const closeDeleteDialog = () => {
        setDeleteTarget(null);
        setDeleteError(null);
    };

    const confirmDelete = async () => {
        if (!deleteTarget) return;
        const { type, item } = deleteTarget;
        setIsDeleting(true); // 続けて押したときに、二重に削除しないようにする
        try {
            let res;
            if (type === 'ingredients') res = await ingredientApi.delete(item.id);
            else if (type === 'preps') res = await prepApi.delete(item.id);
            else if (type === 'dishes') res = await dishApi.delete(item.id);

            if (res?.success) {
                toast.success('削除しました');
                setDeleteTarget(null);
                fetchData();
            }
        } catch (error: any) {
            console.error('Delete failed:', error);
            const message = error.response?.data?.message || '削除できませんでした。';
            setDeleteError(message);
        } finally {
            setIsDeleting(false);
        }
    };

    const activeLabel = TABS.find(tab => tab.type === activeTab)?.label;
    const currentCount = counts[activeTab];
    const currentSearch = searchTerms[activeTab];
    // table-layout: fixed の列幅計算は th/td の列数と colSpan が一致していないと崩れるため、
    // 「データがありません」「読み込み中」行の colSpan はタブごとの実列数に合わせる。
    // 下の thead の <th> の数と必ず一致させること。
    const columnCount = COLUMN_COUNT[activeTab];

    return (
        <div className="list-page-container">
            {/* ヘッダー */}
            <div className="page-header">
                <div className="title-section">
                    <div className="icon-badge">
                        <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M4 6H20M4 12H20M4 18H14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                        </svg>
                    </div>
                    <h1>一覧</h1>
                </div>

                <div className="tabs-wrapper">
                    {TABS.map(({ type, label }) => (
                        <Button
                            key={type}
                            type="button"
                            variant="ghost"
                            className={TAB_CLASS}
                            onClick={() => setActiveTab(type)}
                            aria-pressed={activeTab === type}
                        >
                            {label}
                        </Button>
                    ))}
                </div>
            </div>

            {/* コントロールバー */}
            <div className="control-bar">
                <div className="info-badge">全：<span>{hasLoadError ? '-' : currentCount}</span> 件</div>
                <div className="search-box">
                    <span className="search-icon" aria-hidden="true">🔍</span>
                    <Input
                        type="text"
                        className="h-auto rounded-[1rem] border-2 border-[#f1f5f9] bg-[#fcfcfc] py-3 pr-4 pl-[2.8rem] text-base font-medium transition-all focus-visible:border-[#10b981] focus-visible:bg-white focus-visible:ring-4 focus-visible:ring-[#10b981]/10 md:text-base"
                        placeholder={`${activeLabel}を検索...`}
                        aria-label={`${activeLabel}を検索`}
                        value={currentSearch}
                        onChange={handleSearchChange}
                    />
                </div>
            </div>

            {/* ══ デスクトップ: テーブル ══════════════════════════════════ */}
            <div className="table-wrapper">
                <table className="custom-table">
                    <thead>
                        {activeTab === 'ingredients' && (
                            <tr><th>食材名</th><th>単価</th><th>購入先</th><th>ジャンル</th><th className="text-center">操作</th></tr>
                        )}
                        {activeTab === 'preps' && (
                            <tr><th>仕込み名</th><th>単価</th><th>使用食材</th><th className="text-center">操作</th></tr>
                        )}
                        {activeTab === 'dishes' && (
                            <tr><th>お品</th><th>合計金額</th><th>使用仕込み</th><th className="text-center">操作</th></tr>
                        )}
                    </thead>
                    <tbody>
                        <AnimatePresence mode="popLayout">
                            {isLoading ? (
                                <motion.tr initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                                    <td colSpan={columnCount} className="loading-cell">読み込み中...</td>
                                </motion.tr>
                            ) : hasLoadError ? (
                                <tr><td colSpan={columnCount}><LoadError onRetry={fetchData} /></td></tr>
                            ) : (
                                <>
                                    {activeTab === 'ingredients' && ingredients.map((item) => (
                                        <motion.tr key={item.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}>
                                            <td><Button type="button" variant="ghost" className={NAME_CLASS} onClick={() => handleEdit('ingredients', item.id!)}>{item.name}</Button></td>
                                            <td className="font-mono text-emerald-600 font-bold">¥ {(item.price / item.quantity).toFixed(2)}/{item.unit}</td>
                                            <td className="text-gray-500">{item.store}</td>
                                            <td className="text-gray-500">{(item as any).genre || '-'}</td>
                                            <td className="actions-cell">
                                                <Button type="button" variant="ghost" className={EDIT_ICON_CLASS} onClick={() => handleEdit('ingredients', item.id!)} title="編集" aria-label={`${item.name}を編集`}>✏️</Button>
                                                <Button type="button" variant="ghost" className={DELETE_ICON_CLASS} onClick={() => handleDeleteClick('ingredients', item)} title="削除" aria-label={`${item.name}を削除`}>🗑️</Button>
                                            </td>
                                        </motion.tr>
                                    ))}
                                    {activeTab === 'preps' && preps.map((item) => (
                                        <motion.tr key={item.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}>
                                            <td><Button type="button" variant="ghost" className={NAME_CLASS} onClick={() => handleEdit('preps', item.id)}>{item.prep_name || item.name}</Button></td>
                                            <td className="font-mono text-emerald-600 font-bold">¥ {item.unit_price != null ? Number(item.unit_price).toFixed(2) : '-'}<span className="text-gray-400 font-normal text-xs">/g</span></td>
                                            <td className="text-xs text-gray-500">{item.ingredient_names?.join(', ') || '-'}</td>
                                            <td className="actions-cell">
                                                <Button type="button" variant="ghost" className={EDIT_ICON_CLASS} onClick={() => handleEdit('preps', item.id)} title="編集" aria-label={`${item.prep_name || item.name}を編集`}>✏️</Button>
                                                <Button type="button" variant="ghost" className={DELETE_ICON_CLASS} onClick={() => handleDeleteClick('preps', item)} title="削除" aria-label={`${item.prep_name || item.name}を削除`}>🗑️</Button>
                                            </td>
                                        </motion.tr>
                                    ))}
                                    {activeTab === 'dishes' && dishes.map((item) => {
                                        const judgment = getDishCostJudgment(item);
                                        const costRatio = item.selling_price && item.selling_price > 0
                                            ? ((item.price ?? 0) / item.selling_price * 100).toFixed(1)
                                            : null;
                                        return (
                                            <motion.tr key={item.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} className={judgment ? `cost-row--${judgment}` : ''}>
                                                <td>
                                                    <div className="dish-name-cell">
                                                        <Button type="button" variant="ghost" className={NAME_CLASS} onClick={() => handleEdit('dishes', item.id!)}>{item.name}</Button>
                                                        {judgment === 'danger' && <span className="cost-badge cost-badge--danger" title={`原価率 ${costRatio}%（赤字リスク）`}>✗ {costRatio}%</span>}
                                                        {judgment === 'warning' && <span className="cost-badge cost-badge--warning" title={`原価率 ${costRatio}%（要注意）`}>△ {costRatio}%</span>}
                                                    </div>
                                                </td>
                                                <td>
                                                    <div className="price-cell">
                                                        <span className="font-mono text-gray-600">原価 ¥{(item.price ?? 0).toLocaleString()}</span>
                                                        {item.selling_price != null && <span className="font-mono text-blue-600 font-bold">売 ¥{item.selling_price.toLocaleString()}</span>}
                                                    </div>
                                                </td>
                                                <td className="text-xs text-gray-400">{item.dishes?.map((p: any) => p.prep_name || p.name).join(', ') || '-'}</td>
                                                <td className="actions-cell">
                                                    <Button type="button" variant="ghost" className={EDIT_ICON_CLASS} onClick={() => handleEdit('dishes', item.id!)} title="編集" aria-label={`${item.name}を編集`}>✏️</Button>
                                                    <Button type="button" variant="ghost" className={DELETE_ICON_CLASS} onClick={() => handleDeleteClick('dishes', item)} title="削除" aria-label={`${item.name}を削除`}>🗑️</Button>
                                                </td>
                                            </motion.tr>
                                        );
                                    })}
                                    {currentCount === 0 && (
                                        <tr><td colSpan={columnCount} className="empty-cell">データがありません</td></tr>
                                    )}
                                </>
                            )}
                        </AnimatePresence>
                    </tbody>
                </table>
            </div>

            {/* ══ モバイル: スワイプカードリスト ══════════════════════════ */}
            <div
                className="mobile-card-list"
                onClick={() => { if (swipeOpenId !== null) setSwipeOpenId(null); }}
            >
                <AnimatePresence mode="popLayout">
                    {isLoading ? (
                        <motion.div key="loading" className="mobile-loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                            読み込み中...
                        </motion.div>
                    ) : hasLoadError ? (
                        <LoadError key="error" onRetry={fetchData} />
                    ) : (
                        <>
                            {activeTab === 'ingredients' && (
                                ingredients.length === 0
                                    ? <div key="empty-ingredients" className="mobile-empty">データがありません</div>
                                    : ingredients.map((item) => (
                                        <SwipeableCard
                                            key={item.id}
                                            itemId={item.id!}
                                            itemName={item.name}
                                            swipeOpenId={swipeOpenId}
                                            setSwipeOpenId={setSwipeOpenId}
                                            onEdit={() => handleEdit('ingredients', item.id!)}
                                            onDeleteClick={() => handleDeleteClick('ingredients', item)}
                                        >
                                            <div className="card-name">{item.name}</div>
                                            <div className="card-price">¥{(item.price / item.quantity).toFixed(2)}<span className="card-unit">/{item.unit}</span></div>
                                            <div className="card-sub">{item.store}{(item as any).genre ? ` · ${(item as any).genre}` : ''}</div>
                                        </SwipeableCard>
                                    ))
                            )}
                            {activeTab === 'preps' && (
                                preps.length === 0
                                    ? <div key="empty-preps" className="mobile-empty">データがありません</div>
                                    : preps.map((item) => (
                                        // preps は any[] 型のため非 null アサーション不要（API レスポンス上 id は必須）。
                                        // ingredients/dishes は id?: number の型定義のため item.id! を使用している。
                                        <SwipeableCard
                                            key={item.id}
                                            itemId={item.id}
                                            itemName={item.prep_name || item.name}
                                            swipeOpenId={swipeOpenId}
                                            setSwipeOpenId={setSwipeOpenId}
                                            onEdit={() => handleEdit('preps', item.id)}
                                            onDeleteClick={() => handleDeleteClick('preps', item)}
                                        >
                                            <div className="card-name">{item.prep_name || item.name}</div>
                                            <div className="card-price">¥{item.unit_price != null ? Number(item.unit_price).toFixed(2) : '-'}<span className="card-unit">/g</span></div>
                                            <div className="card-sub">{item.ingredient_names?.join(', ') || '-'}</div>
                                        </SwipeableCard>
                                    ))
                            )}
                            {activeTab === 'dishes' && (
                                dishes.length === 0
                                    ? <div key="empty-dishes" className="mobile-empty">データがありません</div>
                                    : dishes.map((item) => {
                                        const judgment = getDishCostJudgment(item);
                                        const costRatio = item.selling_price && item.selling_price > 0
                                            ? ((item.price ?? 0) / item.selling_price * 100).toFixed(1)
                                            : null;
                                        return (
                                            <SwipeableCard
                                                key={item.id}
                                                itemId={item.id!}
                                                itemName={item.name}
                                                swipeOpenId={swipeOpenId}
                                                setSwipeOpenId={setSwipeOpenId}
                                                onEdit={() => handleEdit('dishes', item.id!)}
                                                onDeleteClick={() => handleDeleteClick('dishes', item)}
                                            >
                                                <div className={`card-name ${judgment ? `card-name--${judgment}` : ''}`}>
                                                    {item.name}
                                                    {judgment === 'danger' && <span className="cost-badge cost-badge--danger">✗ {costRatio}%</span>}
                                                    {judgment === 'warning' && <span className="cost-badge cost-badge--warning">△ {costRatio}%</span>}
                                                </div>
                                                <div className="card-price">原価 ¥{(item.price ?? 0).toLocaleString()}</div>
                                                {item.selling_price != null && (
                                                    <div className="card-selling-price">売 ¥{item.selling_price.toLocaleString()}</div>
                                                )}
                                                <div className="card-sub">{item.dishes?.map((p: any) => p.prep_name || p.name).join(', ') || '-'}</div>
                                            </SwipeableCard>
                                        );
                                    })
                            )}
                        </>
                    )}
                </AnimatePresence>
            </div>

            {/* 削除確認モーダル */}
            <AnimatePresence>
                {deleteTarget && (
                    <div className="modal-overlay" onKeyDown={(e) => { if (e.key === 'Escape' && !isDeleting) closeDeleteDialog(); }}>
                        <FocusLock returnFocus className="flex w-full justify-center">
                            <motion.div className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-dialog-title" initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}>
                                <h2 id="delete-dialog-title">削除の確認</h2>
                                <p>「<strong>{deleteTarget.item.name || deleteTarget.item.prep_name}</strong>」を本当に削除しますか？</p>
                                {deleteError ? (
                                    <p className="error-text" role="alert">{deleteError}</p>
                                ) : (
                                    <p className="warning-text">この操作は取り消せません。</p>
                                )}
                                <div className="modal-actions">
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        className={`${DIALOG_BUTTON_CLASS} bg-[#f1f5f9] text-[#64748b] hover:bg-[#e2e8f0] hover:text-[#64748b]`}
                                        id="delete-dialog-close"
                                        onClick={closeDeleteDialog}
                                        disabled={isDeleting}
                                    >
                                        {deleteError ? '閉じる' : 'キャンセル'}
                                    </Button>
                                    {!deleteError && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            className={`${DIALOG_BUTTON_CLASS} bg-[#ef4444] text-white shadow-[0_8px_20px_rgba(239,68,68,0.3)] hover:-translate-y-0.5 hover:bg-[#dc2626] hover:text-white hover:shadow-[0_10px_25px_rgba(239,68,68,0.4)]`}
                                            onClick={confirmDelete}
                                            disabled={isDeleting}
                                        >
                                            {isDeleting ? '削除中...' : '削除する'}
                                        </Button>
                                    )}
                                </div>
                            </motion.div>
                        </FocusLock>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default ListPage;
