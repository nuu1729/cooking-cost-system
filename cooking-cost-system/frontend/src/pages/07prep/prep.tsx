import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'react-hot-toast';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { prepApi } from '@/api';
import { Ingredient, PrepItem, CreatePrepRequest } from '../../types';
import FocusLock from 'react-focus-lock';
import { Pencil, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RECIPE_BUTTON, RECIPE_ERROR, RECIPE_LABEL, recipeInput } from '@/lib/ui-classes';
import './prep.scss';

/** 編集中にメニューから新規登録を開くと、URL の id だけが変わる。前の内容を引き継がないよう、作り直す */
const PrepPage: React.FC = () => {
    const [searchParams] = useSearchParams();
    return <PrepForm key={searchParams.get('id') ?? 'new'} />;
};

const PrepForm: React.FC = () => {
    const navigate = useNavigate();

    // --- State: 左カラム ---
    const [searchTerm, setSearchTerm] = useState('');
    const [suggestions, setSuggestions] = useState<Ingredient[]>([]);
    const [selectedIngredient, setSelectedIngredient] = useState<Ingredient | null>(null);
    const [amount, setAmount] = useState<string>('');
    const [amountError, setAmountError] = useState('');
    const [calculatedCost, setCalculatedCost] = useState<number>(0);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [isEditing, setIsEditing] = useState<string | null>(null);

    // --- State: 右カラム ---
    const [prepName, setPrepName] = useState('');
    const [yieldAmount, setYieldAmount] = useState<string>('');
    const [yieldAmountError, setYieldAmountError] = useState('');
    const [items, setItems] = useState<PrepItem[]>([]);
    const [totalCost, setTotalCost] = useState(0);
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [searchParams] = useSearchParams();

    // --- Effects ---
    useEffect(() => {
        const id = searchParams.get('id');
        if (id) {
            (async () => {
                try {
                    const res = await prepApi.getById(Number(id));
                    if (res.success && res.data) {
                        const data = res.data;

                        // バックエンドは name / quantity / unit で返す
                        // フロントの state名 (prep_name / yield_amount / yield_unit) と異なるため両方に対応
                        setPrepName(data.prep_name || data.name || '');
                        setYieldAmount(String(data.yield_amount ?? data.quantity ?? 0));

                        // バックエンドは "ingredients" キーで返す
                        // (get_prep が ingredients リストを返す構造)
                        const ingredientsList: any[] = data.items || data.ingredients || [];
                        setItems(ingredientsList.map((it: any) => ({
                            id: Math.random().toString(36).substr(2, 9),
                            ingredient_id: it.ingredient_id,
                            amount: Number(it.amount),
                            unit: it.unit || it.ingredient_unit || '',
                            cost: Number(it.cost),
                            ingredient: it.ingredient || {
                                id: it.ingredient_id,
                                name: it.ingredient_name || '(不明)',
                                store: it.ingredient_store || it.store || '-',
                                unit: it.ingredient_unit || '',
                                price: it.ingredient_price ?? 0,
                                quantity: it.ingredient_quantity ?? 1,
                                unit_price: it.ingredient_unit_price ?? 0,
                            }
                        })));
                    }
                } catch (e) {
                    console.error('Failed to load prep by ID', e);
                }
            })();
        }
    }, [searchParams]);

    useEffect(() => {
        const fetch = async () => {
            if (searchTerm.length < 1) { setSuggestions([]); return; }
            try {
                const res = await prepApi.searchIngredients(searchTerm);
                if (res.success && res.data) setSuggestions(res.data);
            } catch (e) { console.error(e); }
        };
        const t = setTimeout(fetch, 300);
        return () => clearTimeout(t);
    }, [searchTerm]);

    useEffect(() => {
        const n = parseFloat(amount);
        if (selectedIngredient && !isNaN(n) && n > 0) {
            const unitPrice = selectedIngredient.price / selectedIngredient.quantity;
            setCalculatedCost(Math.round(unitPrice * n));
        } else {
            setCalculatedCost(0);
        }
    }, [selectedIngredient, amount]);

    useEffect(() => {
        setTotalCost(items.reduce((s, i) => s + i.cost, 0));
    }, [items]);

    // --- Handlers ---
    /** 左カラムの入力と、リストの編集状態を元に戻す */
    const clearInput = () => {
        setIsEditing(null);
        setSearchTerm(''); setSelectedIngredient(null); setAmount(''); setAmountError(''); setCalculatedCost(0);
    };

    const handleSelectIngredient = (ing: Ingredient) => {
        setSelectedIngredient(ing);
        setSearchTerm(ing.name);
        setShowSuggestions(false);
    };

    const handleAddItem = () => {
        const n = parseFloat(amount);
        if (!selectedIngredient) { toast.error('食材を選択してください'); return; }
        if (amount === '' || !/^\d+(\.\d+)?$/.test(amount)) {
            setAmountError('半角数字で入力してください'); return;
        }
        if (n <= 0) { setAmountError('0より大きい値を入力してください'); return; }
        setAmountError('');

        if (!isEditing) {
            const duplicate = items.find(i => i.ingredient_id === selectedIngredient.id);
            if (duplicate) {
                setAmountError(`「${selectedIngredient.name}」はすでに追加されています`);
                toast.error(`「${selectedIngredient.name}」はすでにリストに追加されています`);
                return;
            }
        }

        const newItem: PrepItem = {
            id: isEditing || Math.random().toString(36).substr(2, 9),
            ingredient_id: selectedIngredient.id!,
            amount: n,
            unit: selectedIngredient.unit,
            cost: calculatedCost,
            ingredient: selectedIngredient
        };

        if (isEditing) {
            setItems(prev => prev.map(item => item.id === isEditing ? newItem : item));
            toast.success('更新しました');
        } else {
            setItems(prev => [...prev, newItem]);
            toast.success('リストに追加しました');
        }
        clearInput();
    };

    const handleEditItem = (item: PrepItem) => {
        setIsEditing(item.id!);
        setSelectedIngredient(item.ingredient!);
        setSearchTerm(item.ingredient!.name);
        setAmount(String(item.amount));
        setAmountError('');
    };

    const handleDeleteItem = (id: string) => {
        setItems(prev => prev.filter(item => item.id !== id));
        if (isEditing === id) clearInput();
        toast.success('削除しました');
    };

    const handleConfirm = () => {
        if (isEditing) {
            toast.error('編集中の食材があります。「変更を保存」か「キャンセル」を押してください'); return;
        }
        if (!prepName) { toast.error('仕込み名を入力してください'); return; }
        if (yieldAmount === '' || !/^\d+(\.\d+)?$/.test(yieldAmount)) {
            setYieldAmountError('半角数字で入力してください');
            toast.error('仕込み量を正しく入力してください'); return;
        }
        if (parseFloat(yieldAmount) <= 0) {
            setYieldAmountError('0より大きい値を入力してください');
            toast.error('仕込み量を正しく入力してください'); return;
        }
        if (items.length === 0) { toast.error('食材を1件以上追加してください'); return; }
        setYieldAmountError('');
        setShowConfirmModal(true);
    };

    const handleFinalSubmit = async () => {
        setIsSubmitting(true);
        const request: CreatePrepRequest = {
            prep_name: prepName,
            yield_amount: parseFloat(yieldAmount),
            yield_unit: 'g',
            total_cost: totalCost,
            items: items.map(item => ({
                ingredient_id: item.ingredient_id,
                amount: item.amount,
                unit: item.unit,
                cost: item.cost
            }))
        };
        try {
            const editId = searchParams.get('id');
            const res = editId
                ? await prepApi.update(Number(editId), request)
                : await prepApi.create(request);
            if (res.success) {
                toast.success(editId ? '仕込みを更新しました' : '仕込みを登録しました');
                setShowConfirmModal(false);
                navigate('/list', { state: { tab: 'preps' } });
            }
        } catch (e) {
            console.error('Failed to save prep', e);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <motion.div
            className="prep-page"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
        >
            <div className="prep-layout">

                {/* ===================== 左カラム ===================== */}
                <aside className="prep-left">
                    {/* ヘッダー */}
                    <div className="prep-header">
                        <div className="prep-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
                            </svg>
                        </div>
                        <div>
                            <h1 className="prep-title">仕込み</h1>
                            <p className="prep-desc">登録した食材を選択して追加してください。</p>
                        </div>
                    </div>

                    {/* 商品名（検索） */}
                    <div className="form-block">
                        <Label htmlFor="prep-search" className={RECIPE_LABEL}>商品名（検索）</Label>
                        <div
                            className="input-wrap"
                            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setShowSuggestions(false); }}
                            onKeyDown={(e) => { if (e.key === 'Escape') setShowSuggestions(false); }}
                        >
                            <Input
                                id="prep-search"
                                type="text"
                                className={recipeInput()}
                                value={searchTerm}
                                aria-describedby={searchTerm !== '' && !selectedIngredient ? 'prep-search-hint' : undefined}
                                onChange={(e) => {
                                    setSearchTerm(e.target.value);
                                    setSelectedIngredient(null); // 書き換える前に選んだ食材のまま追加されるのを防ぐ
                                    setShowSuggestions(true);
                                }}
                                onFocus={() => setShowSuggestions(true)}
                                placeholder="例：トマト"
                            />
                            {showSuggestions && suggestions.length > 0 && (
                                /* onMouseDown: 候補を押したときに入力欄のフォーカスが外れ、選ぶ前に閉じるのを防ぐ */
                                <ul className="suggest-list" onMouseDown={(e) => e.preventDefault()}>
                                    {suggestions.map(ing => (
                                        <li key={ing.id}>
                                            <button
                                                type="button"
                                                className="suggest-item"
                                                onClick={(e) => {
                                                    handleSelectIngredient(ing);
                                                    // キーボードで選んだとき（detail が 0）は、続けて量を入力できるようにする
                                                    if (e.detail === 0) document.getElementById('prep-amount')?.focus();
                                                }}
                                            >
                                                <span className="si-name">{ing.name}</span>
                                                <span className="si-meta">{ing.store} / ¥{(ing.price / ing.quantity).toFixed(1)}/{ing.unit}</span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                        {searchTerm !== '' && !selectedIngredient && (
                            <p id="prep-search-hint" className="mt-0.5 text-xs text-[#666]">候補から食材を選んでください</p>
                        )}
                    </div>

                    {/* 量 */}
                    <div className="form-block">
                        <Label htmlFor="prep-amount" className={RECIPE_LABEL}>量</Label>
                        <div className="amount-row">
                            <Input
                                id="prep-amount"
                                type="text"
                                inputMode="decimal"
                                className={recipeInput('text-right')}
                                aria-invalid={amountError !== ''}
                                aria-describedby={amountError ? 'prep-amount-error' : undefined}
                                value={amount}
                                onChange={(e) => {
                                    const v = e.target.value;
                                    if (v === '' || /^\d*\.?\d*$/.test(v)) { setAmount(v); setAmountError(''); }
                                }}
                                placeholder="0"
                            />
                            <div className="unit-pill">
                                <span>{selectedIngredient?.unit || ''}</span>
                            </div>
                        </div>
                        {amountError && <p id="prep-amount-error" className={RECIPE_ERROR}>{amountError}</p>}
                    </div>

                    {/* 値段 */}
                    <div className="form-block">
                        <Label htmlFor="prep-cost" className={RECIPE_LABEL}>値段</Label>
                        <div className="price-row">
                            <span className="yen">¥</span>
                            <Input
                                id="prep-cost"
                                type="text"
                                className={recipeInput('text-right pl-8 cursor-default text-[#666]')}
                                value={calculatedCost === 0 ? '' : calculatedCost.toLocaleString()}
                                readOnly
                                placeholder="200"
                                tabIndex={-1}
                            />
                        </div>
                    </div>

                    {/* 追加ボタン */}
                    <Button
                        onClick={handleAddItem}
                        disabled={!selectedIngredient || amount === '' || parseFloat(amount) <= 0}
                        {...RECIPE_BUTTON.add}
                    >
                        {isEditing ? '変更を保存' : 'リスト\n追加'}
                    </Button>

                    {isEditing && (
                        <Button onClick={clearInput} {...RECIPE_BUTTON.cancelEdit}>
                            キャンセル
                        </Button>
                    )}
                </aside>

                {/* ===================== 右カラム ===================== */}
                <main className="prep-right">
                    {/* 食材カードエリア */}
                    <div className="cards-area">
                        {items.length === 0 ? (
                            <div className="cards-empty">食材が追加されていません</div>
                        ) : (
                            <AnimatePresence>
                                <div className="cards-grid">
                                    {items.map(item => (
                                        <motion.div
                                            key={item.id}
                                            className={`item-card${isEditing === item.id ? ' item-card--active' : ''}`}
                                            initial={{ opacity: 0, scale: 0.92 }}
                                            animate={{ opacity: 1, scale: 1 }}
                                            exit={{ opacity: 0, scale: 0.88 }}
                                            layout
                                        >
                                            <div className="ic-body">
                                                <p className="ic-name">{item.ingredient?.name}</p>
                                                <p className="ic-meta">{item.amount}{item.unit} {item.ingredient?.store}</p>
                                                <p className="ic-cost">¥{item.cost.toLocaleString()}</p>
                                            </div>
                                            <div className="ic-actions">
                                                <Button onClick={() => handleEditItem(item)} title="編集" aria-label={`${item.ingredient?.name}を編集`} {...RECIPE_BUTTON.editItem}>
                                                    <Pencil className="size-3.5 max-sm:size-5" strokeWidth={2.5} aria-hidden="true" />
                                                </Button>
                                                <Button onClick={() => handleDeleteItem(item.id!)} title="削除" aria-label={`${item.ingredient?.name}を削除`} {...RECIPE_BUTTON.deleteItem}>
                                                    <Trash2 className="size-3.5 max-sm:size-5" strokeWidth={2.5} aria-hidden="true" />
                                                </Button>
                                            </div>
                                        </motion.div>
                                    ))}
                                </div>
                            </AnimatePresence>
                        )}
                    </div>

                    {/* 下部バー */}
                    <div className="bottom-bar">
                        {/* 左：仕込み名 + 仕込み量 */}
                        <div className="bottom-fields">
                            <div className="form-block">
                                <Label htmlFor="prep-name" className={RECIPE_LABEL}>仕込み名</Label>
                                <Input
                                    id="prep-name"
                                    type="text"
                                    className={recipeInput()}
                                    value={prepName}
                                    onChange={(e) => setPrepName(e.target.value)}
                                    placeholder="例：ごはん中、合わせ味噌"
                                />
                            </div>
                            <div className="form-block">
                                <Label htmlFor="prep-yield" className={RECIPE_LABEL}>仕込み量</Label>
                                <div className="amount-row">
                                    <Input
                                        id="prep-yield"
                                        type="text"
                                        inputMode="decimal"
                                        className={recipeInput('text-right')}
                                        aria-invalid={yieldAmountError !== ''}
                                        aria-describedby={yieldAmountError ? 'prep-yield-error' : undefined}
                                        value={yieldAmount}
                                        onChange={(e) => {
                                            const v = e.target.value;
                                            if (v === '' || /^\d*\.?\d*$/.test(v)) { setYieldAmount(v); setYieldAmountError(''); }
                                        }}
                                        placeholder="0"
                                    />
                                    <div className="unit-pill">
                                        <span>g</span>
                                    </div>
                                </div>
                                {yieldAmountError && <p id="prep-yield-error" className={RECIPE_ERROR}>{yieldAmountError}</p>}
                            </div>
                        </div>

                        {/* 右：合計金額 + 確定ボタン */}
                        <div className="bottom-right">
                            <p className="total-text">合計金額：<span>¥{totalCost.toLocaleString()}</span></p>
                            <Button
                                onClick={handleConfirm}
                                disabled={!prepName || yieldAmount === '' || parseFloat(yieldAmount) <= 0 || items.length === 0}
                                {...RECIPE_BUTTON.confirm}
                            >
                                仕込み確定
                            </Button>
                        </div>
                    </div>
                </main>

            </div>

            {/* ===================== 確認モーダル ===================== */}
            <AnimatePresence>
                {showConfirmModal && (
                    <div className="modal-overlay" onKeyDown={(e) => { if (e.key === 'Escape' && !isSubmitting) setShowConfirmModal(false); }}>
                        <FocusLock returnFocus className="flex w-full justify-center">
                            <motion.div
                                className="modal"
                                role="dialog"
                                aria-modal="true"
                                aria-labelledby="prep-confirm-title"
                                initial={{ scale: 0.92, opacity: 0, y: 16 }}
                                animate={{ scale: 1, opacity: 1, y: 0 }}
                                exit={{ scale: 0.92, opacity: 0, y: 16 }}
                            >
                                <div className="modal-head">
                                    <h2 id="prep-confirm-title">仕込み内容の確認</h2>
                                    <Button onClick={() => setShowConfirmModal(false)} disabled={isSubmitting} aria-label="閉じる" {...RECIPE_BUTTON.dialogClose}><X className="size-5" aria-hidden="true" /></Button>
                                </div>
                                <div className="modal-body">
                                    <div className="modal-row"><span className="ml">仕込み名</span><span className="mv mv--green">{prepName}</span></div>
                                    <div className="modal-row"><span className="ml">仕込み量</span><span className="mv">{yieldAmount} g</span></div>
                                    <div className="modal-row"><span className="ml">合計コスト</span><span className="mv mv--bold">¥ {totalCost.toLocaleString()}</span></div>
                                    <div className="modal-items">
                                        <p className="modal-items-ttl">構成食材 ({items.length}件)</p>
                                        <div className="modal-items-list">
                                            {items.map(item => (
                                                <div key={item.id} className="modal-item">
                                                    <span className="mi-name">{item.ingredient?.name}</span>
                                                    <span className="mi-detail">{item.amount}{item.unit} / ¥{item.cost.toLocaleString()}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                                <div className="modal-foot">
                                    <Button onClick={() => setShowConfirmModal(false)} disabled={isSubmitting} {...RECIPE_BUTTON.dialogCancel}>キャンセル</Button>
                                    <Button onClick={handleFinalSubmit} disabled={isSubmitting} {...RECIPE_BUTTON.dialogSubmit}>
                                        {isSubmitting ? '登録中...' : 'この内容で確定する'}
                                    </Button>
                                </div>
                            </motion.div>
                        </FocusLock>
                    </div>
                )}
            </AnimatePresence>
        </motion.div>
    );
};

export default PrepPage;
