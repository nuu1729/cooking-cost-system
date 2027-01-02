import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ingredientApi, genreApi } from '@/api';
import type { Genre } from '@/api';
import { storesApi, Store } from '@/api/stores';
import { Ingredient } from '../../types';
import { useSearchParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import CreatableSelect from 'react-select/creatable';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formInput } from '@/lib/ui-classes';

// この画面の入力欄。共通の formInput() にフォーカス表現と不正時の背景を足したもの。
// 不正時の枠線・リングは shadcn 基底の aria-invalid:border-destructive / ring に委ね、
// 背景だけ移行前のデザイン（薄い赤）を踏襲している。
const FORM_INPUT_BASE = formInput(
    'focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-emerald-500',
    'aria-invalid:bg-red-50',
);

const buildSelectStyles = (hasError: boolean) => ({
    control: (base: any, state: any) => ({
        ...base,
        backgroundColor: hasError ? '#fef2f2' : '#f0f0f0',
        borderRadius: '1rem',
        border: hasError
            ? '2px solid #fca5a5'
            : state.isFocused ? '2px solid #10b981' : '2px solid transparent',
        boxShadow: hasError
            ? '0 0 0 2px rgba(252,165,165,0.3)'
            : state.isFocused ? '0 0 0 2px rgba(16,185,129,0.2)' : 'none',
        minHeight: '60px',
        cursor: 'pointer',
        '&:hover': { borderColor: hasError ? '#fca5a5' : 'transparent' },
    }),
    valueContainer: (base: any) => ({ ...base, padding: '0 1.25rem' }),
    placeholder: (base: any) => ({ ...base, color: '#9ca3af', fontSize: '1.125rem' }),
    singleValue: (base: any) => ({ ...base, fontSize: '1.125rem', color: '#1f2937' }),
    input: (base: any) => ({ ...base, fontSize: '1.125rem' }),
    menu: (base: any) => ({
        ...base, borderRadius: '1rem', overflow: 'hidden', zIndex: 50,
        boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
    }),
    option: (base: any, state: any) => ({
        ...base,
        backgroundColor: state.isSelected ? '#10b981' : state.isFocused ? '#f0fdf4' : 'white',
        color: state.isSelected ? 'white' : '#1f2937',
        fontSize: '1.125rem',
        padding: '0.75rem 1.25rem',
        cursor: 'pointer',
    }),
    indicatorSeparator: () => ({ display: 'none' }),
    dropdownIndicator: (base: any) => ({ ...base, color: '#9ca3af' }),
});

// Speech Recognition Types
declare global {
    interface Window {
        SpeechRecognition: any;
        webkitSpeechRecognition: any;
    }
}

interface FormData {
    id: number | null;
    nameBefore: string;
    name: string;
    priceBefore: string;
    priceAfter: string;
    quantity: string;
    unit: 'ml' | 'g' | '個';
    supplier_id: string;
    genre_id: string;
}

const EditIngredientPage: React.FC = () => {
    const navigate = useNavigate();
    const [formData, setFormData] = useState<FormData>({
        id: null,
        nameBefore: '',
        name: '',
        priceBefore: '0',
        priceAfter: '',
        quantity: '',
        unit: 'g',
        supplier_id: '',
        genre_id: ''
    });

    const [errors, setErrors] = useState<Partial<Record<keyof FormData, string>>>({});
    const [isConfirming, setIsConfirming] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const [stores, setStores] = useState<Store[]>([]);
    const [genres, setGenres] = useState<Genre[]>([]);
    const [isCreatingStore, setIsCreatingStore] = useState(false);
    const [isCreatingGenre, setIsCreatingGenre] = useState(false);

    // Search State
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<Ingredient[]>([]);
    const [showResults, setShowResults] = useState(false);
    const searchRef = useRef<HTMLDivElement>(null);

    // Voice Input State
    const [isListening, setIsListening] = useState(false);
    const [lastTranscript, setLastTranscript] = useState('');
    const [searchParams] = useSearchParams();

    useEffect(() => {
        storesApi.getAll().then(res => {
            if (res.success && res.data) setStores(res.data);
        }).catch(() => {});
        genreApi.getAll().then(res => {
            if (res.success && res.data) setGenres(res.data);
        }).catch(() => {});
    }, []);

    // ID Load Logic
    useEffect(() => {
        const id = searchParams.get('id');
        if (id) {
            const fetchById = async () => {
                try {
                    const response = await ingredientApi.getById(Number(id));
                    if (response.success && response.data) {
                        handleSelectIngredient(response.data);
                    }
                } catch (error) {
                    console.error('Failed to load ingredient by ID', error);
                }
            };
            fetchById();
        }
    }, [searchParams]);

    // Predictive Search Logic
    useEffect(() => {
        const fetchResults = async () => {
            if (searchQuery.length < 1) { setSearchResults([]); return; }
            try {
                const response = await ingredientApi.getAll({ name: searchQuery, limit: 5 });
                if (response.success && response.data) setSearchResults(response.data);
            } catch (error) {
                console.error('Search failed:', error);
            }
        };
        const timer = setTimeout(fetchResults, 300);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    // Close search results when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
                setShowResults(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleSelectIngredient = (item: Ingredient) => {
        const storeIdFromItem = (item as any).store_id;
        const genreIdStr = item.genre_id ? item.genre_id.toString() : '';
        setFormData({
            id: item.id || null,
            nameBefore: item.name,
            name: item.name,
            priceBefore: item.price.toString(),
            priceAfter: item.price.toString(),
            quantity: item.quantity.toString(),
            unit: item.unit,
            supplier_id: storeIdFromItem ? storeIdFromItem.toString() : '',
            genre_id: genreIdStr
        });
        setSearchQuery('');
        setSearchResults([]);
        setShowResults(false);
        setErrors({});
    };

    const handleCreateStore = async (inputValue: string) => {
        const name = inputValue.trim();
        if (!name) return;
        setIsCreatingStore(true);
        try {
            const res = await storesApi.create(name);
            if (res.success && res.data) {
                setStores(prev => [...prev, res.data!]);
                setFormData(prev => ({ ...prev, supplier_id: res.data!.id.toString() }));
                setErrors(prev => ({ ...prev, supplier_id: undefined }));
                toast.success(`「${name}」を購入先に追加しました`);
            } else {
                toast.error(res.message || '購入先の追加に失敗しました');
            }
        } catch {
            // エラーは API クライアントが通知する
        } finally {
            setIsCreatingStore(false);
        }
    };

    const handleCreateGenre = async (inputValue: string) => {
        const name = inputValue.trim();
        if (!name) return;
        setIsCreatingGenre(true);
        try {
            const res = await genreApi.create({ name });
            if (res.success && res.data) {
                setGenres(prev => [...prev, res.data!]);
                setFormData(prev => ({ ...prev, genre_id: res.data!.id.toString() }));
                toast.success(`「${name}」をジャンルに追加しました`);
            } else {
                toast.error(res.message || 'ジャンルの追加に失敗しました');
            }
        } catch {
            // エラーは API クライアントが通知する
        } finally {
            setIsCreatingGenre(false);
        }
    };

    const isHalfWidthNumber = (value: string) => /^\d+(\.\d+)?$/.test(value);

    const validate = () => {
        const newErrors: Partial<Record<keyof FormData, string>> = {};
        let isValid = true;

        if (!formData.id) {
            toast.error('編集する食材を検索して選択してください');
            return false;
        }
        if (!formData.name.trim()) { newErrors.name = '入力してください'; isValid = false; }
        if (!formData.priceAfter.trim()) {
            newErrors.priceAfter = '入力してください'; isValid = false;
        } else if (!isHalfWidthNumber(formData.priceAfter)) {
            newErrors.priceAfter = '半角数字で入力してください'; isValid = false;
        }
        if (!formData.quantity.trim()) {
            newErrors.quantity = '入力してください'; isValid = false;
        } else if (!isHalfWidthNumber(formData.quantity)) {
            newErrors.quantity = '半角数字で入力してください'; isValid = false;
        }
        if (!formData.supplier_id) { newErrors.supplier_id = '選択してください'; isValid = false; }

        setErrors(newErrors);
        return isValid;
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        if (name === 'priceAfter' || name === 'quantity') {
            if (value !== '' && !/^\d*\.?\d*$/.test(value)) return;
        }
        setFormData(prev => ({ ...prev, [name]: value }));
        if (errors[name as keyof FormData]) {
            setErrors(prev => ({ ...prev, [name]: undefined }));
        }
    };

    const handlePreSubmit = (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (validate()) setIsConfirming(true);
    };

    const handleFinalSubmit = async () => {
        if (!formData.id) return;
        setIsSubmitting(true);
        try {
            const updatePayload: any = {
                id: formData.id,
                name: formData.name,
                price: parseFloat(formData.priceAfter),
                quantity: parseFloat(formData.quantity),
                unit: formData.unit
            };
            if (formData.supplier_id) updatePayload.store_id = parseInt(formData.supplier_id);
            if (formData.genre_id) updatePayload.genre_id = parseInt(formData.genre_id);

            const response = await ingredientApi.update(formData.id, updatePayload);
            if (response.success) {
                toast.success('食材情報を更新しました！');
                setFormData({ id: null, nameBefore: '', name: '', priceBefore: '0', priceAfter: '', quantity: '', unit: 'g', supplier_id: '', genre_id: '' });
                setSearchQuery('');
                setErrors({});
                setIsConfirming(false);
                navigate('/list', { state: { tab: 'ingredients' } });
            } else {
                toast.error(response.message || '更新に失敗しました');
            }
        } catch (error) {
            console.error('Update failed:', error);
        } finally {
            setIsSubmitting(false);
            setIsConfirming(false);
        }
    };

    // Voice Input Parser
    const parseVoiceData = useCallback((text: string) => {
        const data = { ...formData };
        const cleanText = text.replace(/、|。/g, ' ').trim();
        const words = cleanText.split(/\s+/);
        words.forEach((word) => {
            const priceMatch = word.match(/(\d+)円/);
            if (priceMatch) { data.priceAfter = priceMatch[1]; return; }
            const gMatch = word.match(/([\d.]+)グラム/) || word.match(/([\d.]+)g/i);
            if (gMatch) { data.quantity = gMatch[1]; data.unit = 'g'; return; }
            const mlMatch = word.match(/([\d.]+)ミリリットル/) || word.match(/([\d.]+)ml/i);
            if (mlMatch) { data.quantity = mlMatch[1]; data.unit = 'ml'; return; }
            const unitMatch = word.match(/([\d.]+)個/);
            if (unitMatch) { data.quantity = unitMatch[1]; data.unit = '個'; return; }
        });
        const nonDataWords = words.filter(w =>
            !w.includes('円') && !w.includes('g') && !w.includes('グラム') &&
            !w.includes('ml') && !w.includes('ミリ') && !w.includes('個')
        );
        if (nonDataWords.length >= 2) {
            const spoken = nonDataWords[nonDataWords.length - 1];
            const matched = stores.find(s => s.name.includes(spoken) || spoken.includes(s.name));
            if (matched) data.supplier_id = matched.id.toString();
        }
        setFormData(data);
    }, [formData, stores]);

    const startListening = () => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) { toast.error('お使いのブラウザは音声認識に対応していません。'); return; }
        const recognition = new SpeechRecognition();
        recognition.lang = 'ja-JP';
        recognition.onstart = () => setIsListening(true);
        recognition.onresult = (event: any) => {
            const transcript = event.results[0][0].transcript;
            setLastTranscript(transcript);
            parseVoiceData(transcript);
        };
        recognition.onerror = () => setIsListening(false);
        recognition.onend = () => setIsListening(false);
        recognition.start();
    };

    // Modal Keyboard Support
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (!isConfirming) return;
            if (e.key === 'Enter') handleFinalSubmit();
            else if (e.key === 'Escape') setIsConfirming(false);
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isConfirming, formData]);

    const IngredientEditIcon = () => (
        <svg viewBox="0 0 100 100" className="w-9 h-9 text-white" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M30 20 H70 C72.2 20 74 21.8 74 24 V76 C74 78.2 72.2 80 70 80 H30 C27.8 80 26 78.2 26 76 V24 C26 21.8 27.8 20 30 20Z" stroke="currentColor" strokeWidth="3.5" strokeLinejoin="round" />
            <path d="M38 35 H62" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity="0.4" />
            <path d="M38 45 H50" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity="0.4" />
            <path d="M55 58 C55 52 62 48 68 48 C74 48 81 52 81 58 C81 68 74 74 68 74 C62 74 55 68 55 58Z" fill="currentColor" stroke="#10b981" strokeWidth="1.5" />
            <path d="M68 48 Q70 42 74 40" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M78 25 L88 35 L80 43 L70 33 L78 25Z" fill="currentColor" stroke="#10b981" strokeWidth="1" />
            <path d="M70 33 L67 36 L70 39" fill="currentColor" />
        </svg>
    );

    return (
        <div className="min-h-[calc(100vh-var(--spacing-header))] bg-[#f9f9f9] py-16 md:py-6 px-4">
            <div className="max-w-6xl mx-auto">
                <div className="flex flex-col md:flex-row gap-12 items-start">
                    {/* Left Column: Form */}
                    <div className="w-full md:w-2/3 space-y-8 md:space-y-6">
                        <div className="flex items-start gap-4">
                            <div className="w-12 h-12 bg-[#10b981] rounded-xl flex items-center justify-center shadow-lg shadow-green-200/50">
                                <IngredientEditIcon />
                            </div>
                            <div>
                                <h1 className="text-3xl font-bold text-gray-800">食材情報を編集</h1>
                                <p className="text-gray-500 mt-1">購入した食材の情報を編集してください</p>
                            </div>
                        </div>

                        <AnimatePresence>
                            {lastTranscript && (
                                <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="bg-purple-50 border border-purple-100 rounded-2xl p-4 flex items-center gap-3">
                                    <div className="w-8 h-8 bg-purple-500 rounded-full flex items-center justify-center text-white shrink-0">
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                                            <path d="M2 3a1 1 0 011-1h2.153a1 1 0 01.986.836l.74 4.435a1 1 0 01-.54 1.06l-1.548.773a11.037 11.037 0 006.105 6.105l.774-1.548a1 1 0 011.059-.54l4.435.74a1 1 0 01.836.986V17a1 1 0 01-1 1h-2C7.82 18 2 12.18 2 5V3z" />
                                        </svg>
                                    </div>
                                    <p className="text-purple-700 italic text-sm font-medium leading-relaxed font-['Outfit']">"{lastTranscript}"</p>
                                    <Button type="button" variant="ghost" size="icon" onClick={() => setLastTranscript('')} aria-label="音声入力の内容を閉じる" className="ml-auto text-purple-300 hover:bg-transparent hover:text-purple-500 transition-colors">
                                        <svg xmlns="http://www.w3.org/2000/svg" className="size-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                            <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                                        </svg>
                                    </Button>
                                </motion.div>
                            )}
                        </AnimatePresence>

                        <form onSubmit={handlePreSubmit} className="space-y-6 md:space-y-4">
                            {/* 編集する食材の検索 */}
                            <div className="space-y-2 relative" ref={searchRef}>
                                <Label htmlFor="edit-search" className="text-lg font-bold text-gray-700 ml-1">編集する食材を検索</Label>
                                <Input id="edit-search" type="text" value={searchQuery}
                                    onChange={(e) => { setSearchQuery(e.target.value); setShowResults(true); }}
                                    onFocus={() => setShowResults(true)} placeholder="例：トマト" autoComplete="off"
                                    className={FORM_INPUT_BASE} />
                                <AnimatePresence>
                                    {showResults && searchResults.length > 0 && (
                                        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="absolute z-50 w-full mt-2 bg-white rounded-2xl shadow-2xl border border-gray-100 overflow-hidden">
                                            {searchResults.map((item) => (
                                                <Button key={item.id} type="button" variant="ghost" onClick={() => handleSelectIngredient(item)} className="w-full h-auto px-6 py-4 rounded-none justify-between text-left font-normal hover:bg-gray-50 transition-colors group border-b border-gray-50 last:border-none">
                                                    <div>
                                                        <div className="font-bold text-gray-800 group-hover:text-emerald-600">{item.name}</div>
                                                        <div className="text-xs text-gray-400">{item.store}</div>
                                                    </div>
                                                    <div className="text-sm font-bold text-gray-400">¥{item.price.toLocaleString()}</div>
                                                </Button>
                                            ))}
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>

                            {/* 商品名 */}
                            <div className="space-y-2">
                                <Label htmlFor="edit-name" className="text-lg font-bold text-gray-700 ml-1 flex justify-between">
                                    <span>商品名</span>
                                    {errors.name && <span className="text-sm text-red-700 font-normal">{errors.name}</span>}
                                </Label>
                                <Input id="edit-name" type="text" name="name" value={formData.name} onChange={handleChange} autoComplete="off"
                                    aria-invalid={!!errors.name}
                                    className={FORM_INPUT_BASE} />
                            </div>

                            {/* 価格 (Before & After) */}
                            <div className="flex flex-col md:flex-row gap-6">
                                <div className="flex-1 space-y-2">
                                    <Label htmlFor="edit-price-before" className="text-lg font-bold text-gray-700 ml-1">価格 (変更前)</Label>
                                    <div className="relative opacity-60">
                                        <span className="absolute left-6 top-1/2 -translate-y-1/2 text-gray-500 text-lg" aria-hidden="true">¥</span>
                                        <Input id="edit-price-before" type="text" readOnly value={Number(formData.priceBefore).toLocaleString()} className="w-full h-auto pl-12 pr-6 py-4 bg-gray-100 border-2 border-transparent rounded-2xl text-lg md:text-lg font-bold" />
                                    </div>
                                </div>
                                <div className="flex-1 space-y-2">
                                    <Label htmlFor="edit-price-after" className="text-lg font-bold text-gray-700 ml-1 flex justify-between">
                                        <span>価格 (変更後)</span>
                                        {errors.priceAfter && <span className="text-sm text-red-700 font-normal">{errors.priceAfter}</span>}
                                    </Label>
                                    <div className="relative">
                                        <span className="absolute left-6 top-1/2 -translate-y-1/2 text-gray-500 text-lg" aria-hidden="true">¥</span>
                                        <Input id="edit-price-after" type="text" inputMode="decimal" name="priceAfter" value={formData.priceAfter} onChange={handleChange} placeholder="300"
                                            aria-invalid={!!errors.priceAfter}
                                            className={`${FORM_INPUT_BASE} pl-12 pr-6 text-right`} />
                                    </div>
                                </div>
                            </div>

                            {/* 量 & 単位 */}
                            <div className="space-y-2">
                                <Label htmlFor="edit-quantity" className="text-lg font-bold text-gray-700 ml-1 flex justify-between">
                                    <span>量</span>
                                    {errors.quantity && <span className="text-sm text-red-700 font-normal">{errors.quantity}</span>}
                                </Label>
                                <div className="flex gap-4">
                                    <Input id="edit-quantity" type="text" inputMode="decimal" name="quantity" value={formData.quantity} onChange={handleChange} placeholder="0"
                                        aria-invalid={!!errors.quantity}
                                        className={`${FORM_INPUT_BASE} w-auto flex-grow text-right`} />
                                    <div className="relative min-w-[100px]">
                                        {/* shadcn の Select（Radix）へは置き換えていない。
                                            ネイティブ <select> は iOS でOSのピッカーが出るなどモバイルUXが優れており、
                                            本アプリは実機確認を重視しているため（#22 / #63 / #130）。
                                            視覚ラベルは「量」しかないので aria-label で単位であることを補う */}
                                        <select name="unit" aria-label="単位" value={formData.unit} onChange={handleChange} className="w-full h-full px-6 py-4 bg-[#f0f0f0] border-none rounded-2xl focus:ring-2 focus:ring-emerald-500 transition-all outline-none appearance-none cursor-pointer text-lg font-medium">
                                            <option value="g">g</option>
                                            <option value="ml">ml</option>
                                            <option value="個">個</option>
                                        </select>
                                        <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
                                            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                                                <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                                            </svg>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* 購入先 */}
                            <div className="space-y-2">
                                {/* react-select は inputId で内部 input の id を指定できるため、
                                    Label の htmlFor と正しく紐付けられる */}
                                <Label htmlFor="edit-supplier" className="text-lg font-bold text-gray-700 ml-1 flex justify-between">
                                    <span>購入先</span>
                                    {errors.supplier_id && <span className="text-sm text-red-700 font-normal">{errors.supplier_id}</span>}
                                </Label>
                                <CreatableSelect
                                    inputId="edit-supplier"
                                    value={stores.find(s => s.id.toString() === formData.supplier_id)
                                        ? { value: formData.supplier_id, label: stores.find(s => s.id.toString() === formData.supplier_id)!.name }
                                        : null}
                                    options={stores.map(s => ({ value: s.id.toString(), label: s.name }))}
                                    onChange={(opt) => {
                                        const v = opt ? opt.value : '';
                                        setFormData(prev => ({ ...prev, supplier_id: v }));
                                        if (v) setErrors(prev => ({ ...prev, supplier_id: undefined }));
                                    }}
                                    onCreateOption={handleCreateStore}
                                    isLoading={isCreatingStore}
                                    isDisabled={isCreatingStore}
                                    formatCreateLabel={(v) => `「${v}」を新規追加`}
                                    placeholder="選択または新規入力"
                                    isClearable
                                    noOptionsMessage={() => '一致する購入先がありません'}
                                    styles={buildSelectStyles(!!errors.supplier_id)}
                                />
                            </div>

                            {/* ジャンル */}
                            <div className="space-y-2">
                                <Label htmlFor="edit-genre" className="text-lg font-bold text-gray-700 ml-1">ジャンル</Label>
                                <CreatableSelect
                                    inputId="edit-genre"
                                    value={genres.find(g => g.id.toString() === formData.genre_id)
                                        ? { value: formData.genre_id, label: genres.find(g => g.id.toString() === formData.genre_id)!.name }
                                        : null}
                                    options={genres.map(g => ({ value: g.id.toString(), label: g.name }))}
                                    onChange={(opt) => {
                                        const v = opt ? opt.value : '';
                                        setFormData(prev => ({ ...prev, genre_id: v }));
                                    }}
                                    onCreateOption={handleCreateGenre}
                                    isLoading={isCreatingGenre}
                                    isDisabled={isCreatingGenre}
                                    formatCreateLabel={(v) => `「${v}」を新規追加`}
                                    placeholder="選択または新規入力"
                                    isClearable
                                    noOptionsMessage={() => '一致するジャンルがありません'}
                                    styles={buildSelectStyles(false)}
                                />
                            </div>
                        </form>
                    </div>

                    {/* Right Column: Actions */}
                    <div className="w-full md:w-1/3 flex flex-col gap-6 md:gap-4 pt-24 md:pt-16">
                        {/* SVG は size-* 表記が必須。Button 基底の
                            [&_svg:not([class*='size-'])]:size-4 に特異度で負けて縮むため */}
                        <Button asChild variant="ghost" className={`w-full h-auto py-8 md:py-6 rounded-[2rem] text-white hover:text-white flex-col gap-3 shadow-xl transition-all duration-300 ${isListening ? 'bg-red-500 hover:bg-red-500 shadow-red-200' : 'bg-gradient-to-r from-[#a855f7] to-[#ec4899] shadow-purple-200 hover:shadow-purple-300'}`}>
                            <motion.button type="button" onClick={startListening} whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}
                                animate={isListening ? { scale: [1, 1.05, 1], transition: { repeat: Infinity, duration: 1.5 } } : {}}
                                aria-pressed={isListening}>
                                <svg xmlns="http://www.w3.org/2000/svg" className="size-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                                </svg>
                                {/* aria-live: 録音開始/終了はボタン内の文言変化でしか伝わらないため、
                                    スクリーンリーダーにも状態変化を通知する */}
                                <span aria-live="polite" className="text-xl font-bold font-['Outfit']">{isListening ? '聴いています...' : '音声で入力'}</span>
                            </motion.button>
                        </Button>

                        <Button asChild variant="ghost" className="w-full h-auto py-8 md:py-6 rounded-[2rem] bg-[#53b69b] hover:bg-[#53b69b] text-white hover:text-white flex-col gap-3 shadow-xl hover:shadow-emerald-200 transition-all duration-300">
                            <motion.button type="button" whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} onClick={handlePreSubmit}>
                                <div className="flex items-center gap-2">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="size-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                    </svg>
                                    <span className="text-[24px] font-bold font-['Outfit']">変更を確定</span>
                                </div>
                            </motion.button>
                        </Button>
                    </div>
                </div>
            </div>

            {/* Confirmation Modal */}
            <AnimatePresence>
                {isConfirming && (
                    <div className="fixed inset-0 z-modal flex items-center justify-center p-4">
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsConfirming(false)} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
                        <motion.div initial={{ scale: 0.9, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.9, opacity: 0, y: 20 }} className="relative bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl overflow-hidden">
                            <div className="p-10 space-y-8">
                                <div className="text-center space-y-2">
                                    <h3 className="text-2xl font-black text-gray-800 font-['Outfit']">情報の更新確認</h3>
                                    <p className="text-gray-500">この内容で更新してもよろしいですか？</p>
                                </div>
                                <div className="bg-gray-50 rounded-3xl p-8 space-y-4 border border-gray-100">
                                    <div className="flex justify-between border-b border-gray-200 pb-3">
                                        <span className="text-gray-500 font-bold">商品名</span>
                                        <span className="text-right text-gray-800 font-black">
                                            {formData.name !== formData.nameBefore && (
                                                <span className="mr-2 text-gray-400 font-bold line-through">{formData.nameBefore}</span>
                                            )}
                                            {formData.name}
                                        </span>
                                    </div>
                                    <div className="flex justify-between border-b border-gray-200 pb-3">
                                        <span className="text-gray-500 font-bold">価格 (変更前)</span>
                                        <span className="text-gray-400 font-bold line-through">¥{Number(formData.priceBefore).toLocaleString()}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-gray-200 pb-3">
                                        <span className="text-gray-500 font-bold">価格 (変更後)</span>
                                        <span className="text-emerald-600 font-black">¥{Number(formData.priceAfter).toLocaleString()}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-gray-200 pb-3">
                                        <span className="text-gray-500 font-bold">量</span>
                                        <span className="text-gray-800 font-black">{formData.quantity}{formData.unit}</span>
                                    </div>
                                    <div className="flex justify-between border-b border-gray-200 pb-3">
                                        <span className="text-gray-500 font-bold">購入先</span>
                                        <span className="text-gray-800 font-black">{stores.find(s => s.id.toString() === formData.supplier_id)?.name ?? '-'}</span>
                                    </div>
                                    {formData.genre_id && (
                                        <div className="flex justify-between">
                                            <span className="text-gray-500 font-bold">ジャンル</span>
                                            <span className="text-gray-800 font-black">{genres.find(g => g.id.toString() === formData.genre_id)?.name}</span>
                                        </div>
                                    )}
                                </div>
                                <div className="flex flex-col gap-3">
                                    <Button type="button" variant="ghost" onClick={handleFinalSubmit} disabled={isSubmitting} className="w-full h-auto py-5 bg-[#53b69b] text-white hover:text-white font-bold text-xl rounded-2xl shadow-lg shadow-emerald-100 hover:bg-[#45a089] transition-all gap-3 font-['Outfit']">
                                        {isSubmitting ? '更新中...' : '情報を更新する (Enter)'}
                                    </Button>
                                    <Button type="button" variant="ghost" onClick={() => setIsConfirming(false)} disabled={isSubmitting} className="w-full h-auto py-5 bg-gray-100 text-gray-600 hover:text-gray-600 font-bold text-xl rounded-2xl hover:bg-gray-200 transition-all font-['Outfit']">
                                        戻る (ESC)
                                    </Button>
                                </div>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default EditIngredientPage;
