import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ingredientApi, fetchAllPages } from '@/api';
import { Ingredient } from '../../types';
import toast from 'react-hot-toast';
import LoadError from '@/components/common/LoadError';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formInput } from '@/lib/ui-classes';

// Speech Recognition Types
declare global {
    interface Window {
        SpeechRecognition: any;
        webkitSpeechRecognition: any;
    }
}

interface SearchFilters {
    name: string;
    isLowestPrice: boolean;
    isNormalizeQuantity: boolean;
    isNormalizePiece: boolean;
    pieceToGram: string;
}

const SearchIngredientPage: React.FC = () => {
    const [filters, setFilters] = useState<SearchFilters>({
        name: '',
        isLowestPrice: true,
        isNormalizeQuantity: false,
        isNormalizePiece: false,
        pieceToGram: '0'
    });

    const [results, setResults] = useState<Ingredient[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [hasLoadError, setHasLoadError] = useState(false);
    // 入力を続けると前の検索の応答があとから届くことがあるため、最後の検索の結果だけを使う
    const latestRequest = useRef(0);
    const [isListening, setIsListening] = useState(false);
    const [lastTranscript, setLastTranscript] = useState('');

    // Fetch results from DB
    const fetchResults = useCallback(async () => {
        if (filters.name.trim() === '') {
            setResults([]);
            setIsLoading(false);
            return;
        }
        const request = ++latestRequest.current;
        const isLatest = () => request === latestRequest.current;
        setIsLoading(true);
        setHasLoadError(false);
        try {
            const response = await fetchAllPages(page => ingredientApi.getAll({
                name: filters.name,
                sortBy: filters.isLowestPrice ? 'unit_price' : 'created_at',
                sortOrder: 'ASC',
                ...page
            }));
            if (isLatest() && response.success && response.data) {
                setResults(response.data);
            }
        } catch (error) {
            console.error('Search failed:', error);
            if (isLatest()) {
                setResults([]); // 前の検索の結果を、今の検索の結果に見せない
                setHasLoadError(true);
            }
        } finally {
            if (isLatest()) setIsLoading(false);
        }
    }, [filters.name, filters.isLowestPrice]);

    useEffect(() => {
        latestRequest.current += 1;
        setHasLoadError(false);
        setIsLoading(true); // 検索する前に「見つかりませんでした」と表示しない
        const timer = setTimeout(fetchResults, 500);
        return () => clearTimeout(timer);
    }, [fetchResults]);

    const handleFilterChange = (key: keyof SearchFilters, value: any) => {
        setFilters(prev => ({ ...prev, [key]: value }));
    };

    // Voice Input
    const startListening = () => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            toast.error('お使いのブラウザは音声認識に対応していません。');
            return;
        }
        const recognition = new SpeechRecognition();
        recognition.lang = 'ja-JP';
        recognition.onstart = () => setIsListening(true);
        recognition.onresult = (event: any) => {
            const transcript = event.results[0][0].transcript;
            setLastTranscript(transcript);
            // Clean up transcript for search
            const searchQuery = transcript.replace(/を検索|で検索|探し|見つけ/g, '').trim();
            setFilters(prev => ({ ...prev, name: searchQuery }));
        };
        recognition.onerror = () => setIsListening(false);
        recognition.onend = () => setIsListening(false);
        recognition.start();
    };

    // Custom Icon: Search + Magnifying Glass + Ingredients
    const IngredientSearchIcon = () => (
        <svg viewBox="0 0 100 100" className="w-8 h-8 text-white" fill="none" xmlns="http://www.w3.org/2000/svg">
            {/* Magnifying Glass */}
            <circle cx="45" cy="45" r="25" stroke="currentColor" strokeWidth="6" />
            <line x1="63" y1="63" x2="85" y2="85" stroke="currentColor" strokeWidth="8" strokeLinecap="round" />
            {/* Tiny Vegetable icon inside glass */}
            <path d="M40 40 Q45 35 50 40 Q55 45 50 50 Q45 55 40 50 Z" fill="currentColor" opacity="0.6" />
        </svg>
    );

    // Helper to calculate unit price for display/sorting
    // g/ml の場合: ¥/g（1g=1mlなので同値）
    // 個 + isNormalizePiece ON: ¥/g（個→g変換）
    // 個 + isNormalizePiece OFF: ¥/個
    const getUnitPrice = (item: Ingredient) => {
        const price = item.price;
        let quantity = item.quantity;

        if (filters.isNormalizePiece && item.unit === '個') {
            const weight = parseFloat(filters.pieceToGram) || 0;
            if (weight > 0) {
                quantity = quantity * weight; // 個数 × g/個 = 総グラム数
            }
        }

        if (!quantity || quantity === 0) return 0;
        return price / quantity;
    };

    // Sort and highlight logic
    const processedResults = [...results].sort((a, b) => {
        if (filters.isLowestPrice) {
            return getUnitPrice(a) - getUnitPrice(b);
        }
        return 0; // maintain default search order if not sorting by price
    });

    const lowestPriceId = processedResults.length > 0 ? processedResults[0].id : null;

    const isPieceToGramInvalid = !filters.pieceToGram || parseFloat(filters.pieceToGram) <= 0;

    return (
        <div className="min-h-[calc(100vh-var(--spacing-header))] bg-[#f9f9f9] py-16 px-4">
            <div className="max-w-7xl mx-auto">
                {/* Header Section */}
                <div className="flex flex-col md:flex-row justify-between items-start gap-8 mb-12">
                    <div className="flex items-start gap-4">
                        <div className="w-12 h-12 bg-[#10b981] rounded-xl flex items-center justify-center shadow-lg shadow-green-200/50">
                            <IngredientSearchIcon />
                        </div>
                        <div>
                            <h1 className="text-3xl font-bold text-gray-800 font-['Outfit']">食材を検索</h1>
                            <div className="mt-4">
                                {/* 移行前は htmlFor が無く input と紐付いていなかったため id/htmlFor を追加 */}
                                <Label htmlFor="search-name" className="text-sm font-bold text-gray-500 ml-1">商品名</Label>
                                <Input
                                    id="search-name"
                                    type="text"
                                    value={filters.name}
                                    onChange={(e) => handleFilterChange('name', e.target.value)}
                                    placeholder="例：トマト"
                                    className={formInput(
                                        'focus-visible:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-100',
                                        'md:w-80 mt-1',
                                    )}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Search Criteria Panel */}
                    <div className="w-full md:w-auto bg-[#e0e0e0] rounded-[2.5rem] p-8 shadow-inner border border-white/20 min-w-[280px]">
                        <h3 className="text-gray-700 font-black text-lg mb-5 font-['Outfit']">検索条件</h3>
                        <div className="space-y-4">

                            {/* 最安値 */}
                            <Switch
                                label="最安値"
                                active={filters.isLowestPrice}
                                onClick={() => handleFilterChange('isLowestPrice', !filters.isLowestPrice)}
                            />

                            {/* 量を揃える */}
                            <Switch
                                label="量を揃える"
                                active={filters.isNormalizeQuantity}
                                onClick={() => {
                                    const next = !filters.isNormalizeQuantity;
                                    setFilters(prev => ({
                                        ...prev,
                                        isNormalizeQuantity: next,
                                        // OFFにしたら子オプションも連動してOFF
                                        isNormalizePiece: next ? prev.isNormalizePiece : false,
                                    }));
                                }}
                            />

                            {/* 子オプション：量を揃えるに依存 */}
                            <div className={`ml-5 pl-4 border-l-2 rounded-bl-lg transition-all duration-200
                                ${filters.isNormalizeQuantity
                                    ? 'border-emerald-400 opacity-100'
                                    : 'border-gray-300 opacity-35 pointer-events-none select-none'
                                }`}
                            >
                                {/* ラベル */}
                                {!filters.isNormalizeQuantity && (
                                    <p className="text-[10px] text-gray-400 font-bold mb-1">「量を揃える」をONにすると使えます</p>
                                )}

                                {/* 1個を別の単位に揃える */}
                                <Switch
                                    label="1個を別の単位に揃える"
                                    active={filters.isNormalizePiece}
                                    onClick={() => {
                                        if (!filters.isNormalizeQuantity) return;
                                        handleFilterChange('isNormalizePiece', !filters.isNormalizePiece);
                                    }}
                                />

                                {/* pieceToGram 入力（isNormalizePiece ONの時のみ表示） */}
                                {filters.isNormalizePiece && (
                                    <div className="mt-3 ml-2">
                                        <div className="flex items-center gap-2">
                                            <span className="text-sm font-bold text-gray-500 whitespace-nowrap">1個 =</span>
                                            {/* 「1個 = [    ] g」という文の途中にある入力欄で、
                                                視覚的なラベルを置く場所がないため aria-label で補う。
                                                エラー文は aria-describedby で読み上げに含める */}
                                            <Input
                                                id="piece-to-gram"
                                                type="text"
                                                inputMode="decimal"
                                                aria-label="1個あたりのグラム数"
                                                aria-invalid={isPieceToGramInvalid}
                                                aria-describedby={isPieceToGramInvalid ? 'piece-to-gram-error' : undefined}
                                                value={filters.pieceToGram}
                                                onChange={(e) => {
                                                    const v = e.target.value;
                                                    if (v === '' || /^\d*\.?\d*$/.test(v)) {
                                                        handleFilterChange('pieceToGram', v);
                                                    }
                                                }}
                                                placeholder="例: 200"
                                                // 不正時の見た目は自前で border-red-400 を当てず、shadcn Input 基底の
                                                // aria-invalid:border-destructive / ring に任せている。
                                                // aria-invalid を付けた時点で基底クラスが優先されるため、
                                                // 独自指定を残すと二重管理になり実際には効かない
                                                className="w-24 h-auto bg-white border-2 border-transparent rounded-xl px-2 py-1 text-center font-bold text-gray-700 transition-all focus-visible:border-emerald-500"
                                            />
                                            <span className="text-sm font-bold text-gray-500">g</span>
                                        </div>
                                        {isPieceToGramInvalid && (
                                            <p id="piece-to-gram-error" className="text-red-700 text-xs font-bold mt-1.5 ml-1 flex items-center gap-1">
                                                <span aria-hidden="true">⚠</span>
                                                <span>グラム数を入力してください</span>
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>

                        </div>
                    </div>

                    {/* Voice Input Button
                        variant="ghost": 既定 variant の bg-primary と競合させないため。
                        ghost の hover:text-foreground は hover:text-white で打ち消す。
                        hover:bg-muted は bg-gradient（background-image）が上に描画されるので
                        打ち消し不要（実測で hover 時もグラデーションが維持されることを確認）。
                        asChild + motion.button: hover/tap/収録中の拍動アニメーションを維持するため。
                        アイコンの size-10 は必須 — Button の基底クラスに
                        `[&_svg:not([class*='size-'])]:size-4` があり、h-10 w-10 のままだと
                        セレクタ特異度で負けて 16px に縮む。size- を含む名前にすることで除外される */}
                    <Button
                        asChild
                        variant="ghost"
                        className={`h-auto py-8 px-12 rounded-[2rem] text-white hover:text-white flex-col gap-3 shadow-xl transition-all duration-300 ${isListening ? 'bg-red-500 hover:bg-red-500' : 'bg-gradient-to-r from-[#a855f7] to-[#ec4899]'}`}
                    >
                        <motion.button
                            type="button"
                            onClick={startListening}
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.95 }}
                            animate={isListening ? { scale: [1, 1.05, 1], transition: { repeat: Infinity, duration: 1.5 } } : {}}
                            aria-pressed={isListening}
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" className="size-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                            </svg>
                            {/* aria-live: 録音開始/終了はボタン内の文言変化でしか伝わらないため、
                                スクリーンリーダーにも状態変化を通知する */}
                            <span aria-live="polite" className="text-xl font-bold font-['Outfit']">{isListening ? '聴いています...' : '音声で入力'}</span>
                        </motion.button>
                    </Button>
                </div>

                {/* Last Transcript Display */}
                <AnimatePresence>
                    {lastTranscript && (
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0 }}
                            className="bg-purple-50 border border-purple-100 rounded-2xl p-4 flex items-center gap-3 mb-8 max-w-md"
                        >
                            <div className="w-8 h-8 bg-purple-500 rounded-full flex items-center justify-center text-white shrink-0">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                                    <path d="M2 3a1 1 0 011-1h2.153a1 1 0 01.986.836l.74 4.435a1 1 0 01-.54 1.06l-1.548.773a11.037 11.037 0 006.105 6.105l.774-1.548a1 1 0 011.059-.54l4.435.74a1 1 0 01.836.986V17a1 1 0 01-1 1h-2C7.82 18 2 12.18 2 5V3z" />
                                </svg>
                            </div>
                            <p className="text-purple-700 italic text-sm font-medium leading-relaxed font-['Outfit']">
                                "{lastTranscript}" を検索しています...
                            </p>
                            {/* size-5 の理由は音声入力ボタンと同じ（Button の [&_svg]:size-4 対策） */}
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => setLastTranscript('')}
                                aria-label="音声入力の内容を閉じる"
                                className="ml-auto text-purple-300 hover:bg-transparent hover:text-purple-500 transition-colors"
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" className="size-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                                    <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                                </svg>
                            </Button>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Results Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {processedResults.map((item, index) => (
                        <CandidateCard
                            key={item.id}
                            item={item}
                            index={index + 1}
                            isOptimal={item.id === lowestPriceId}
                            normalize={filters.isNormalizeQuantity}
                            normalizePiece={filters.isNormalizePiece}
                            getUnitPrice={getUnitPrice}
                        />
                    ))}
                    {hasLoadError && !isLoading && (
                        <div className="col-span-full"><LoadError onRetry={fetchResults} /></div>
                    )}
                    {processedResults.length === 0 && !isLoading && !hasLoadError && filters.name.trim() && (
                        <div className="col-span-full py-20 text-center">
                            <p className="text-gray-400 text-xl font-bold">該当する食材が見つかりませんでした</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

// Custom Switch Component
//
// shadcn/ui の Switch（Radix）は track + thumb のトグル表現で、この画面の
// 「丸に点」というデザインとは見た目が大きく変わるため採用していない。
// 代わりに素の <button> + role="switch" にして、見た目を保ったまま
// キーボード操作とスクリーンリーダー対応を満たす。
//
// 移行前は onClick 付きの <div> で、Tab でフォーカスできず Enter/Space でも
// 操作できない状態だった（アクセシビリティ上の不具合）。
const Switch: React.FC<{ label: string; active: boolean; onClick: () => void }> = ({ label, active, onClick }) => (
    <button
        type="button"
        role="switch"
        aria-checked={active}
        onClick={onClick}
        className="flex w-full items-center gap-4 cursor-pointer group text-left rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
    >
        <span className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all shrink-0 ${active ? 'bg-emerald-500 border-emerald-500 shadow-lg shadow-emerald-200' : 'bg-white border-gray-400 group-hover:border-gray-600'}`}>
            {active && <span className="w-2 h-2 bg-white rounded-full"></span>}
        </span>
        <span className={`font-bold transition-all ${active ? 'text-gray-800' : 'text-gray-500'}`}>{label}</span>
    </button>
);

// Candidate Card Component
const CandidateCard: React.FC<{
    item: Ingredient;
    index: number;
    isOptimal: boolean;
    normalize: boolean;
    normalizePiece: boolean;
    getUnitPrice: (item: Ingredient) => number;
}> = ({ item, index, isOptimal, normalize, normalizePiece, getUnitPrice }) => {
    const unitPrice = getUnitPrice(item);

    // 緑色単価の表示内容を決定
    // ・g / ml → ¥X / 100g（1g=1ml なので g に統一）
    // ・個 + 変換あり → ¥X / 100g（個→g換算済み）
    // ・個 + 変換なし → ¥X / 個
    const unitPriceDisplay = (() => {
        const isPiece = item.unit === '個';
        if (isPiece && !normalizePiece) {
            // 1個あたりの値段
            const pricePerPiece = item.quantity > 0
                ? Math.round((item.price / item.quantity) * 10) / 10
                : 0;
            return { value: pricePerPiece.toLocaleString(), label: '/ 個' };
        }
        // g / ml（または個→g変換済み）→ 100g あたり
        const per100 = Math.round(unitPrice * 100);
        return { value: per100.toLocaleString(), label: '/ 100g' };
    })();

    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.1 }}
            className={`relative p-8 rounded-[2.5rem] bg-[#e0e0e0] shadow-xl border-4 transition-all ${isOptimal ? 'border-orange-500/50 shadow-orange-200' : 'border-transparent'}`}
        >
            {isOptimal && (
                <div className="absolute -top-4 left-1/2 -translate-x-1/2 bg-orange-500 text-white px-6 py-1 rounded-full text-xs font-black tracking-widest uppercase">
                    Best Value
                </div>
            )}

            <h3 className="text-2xl font-black text-gray-800 mb-8 font-['Outfit'] text-center">
                候補 {index}
            </h3>

            <div className="space-y-6">
                <div>
                    <span className="text-xs font-bold text-gray-500 ml-1">商品名</span>
                    <div className="bg-[#f0f0f0] rounded-2xl px-6 py-3 text-gray-700 font-bold overflow-hidden text-ellipsis whitespace-nowrap">
                        {item.name}
                    </div>
                </div>

                <div>
                    <span className="text-xs font-bold text-gray-500 ml-1">価格</span>
                    <div className="bg-[#f0f0f0] rounded-2xl px-6 py-3 flex justify-between items-center">
                        <span className="text-gray-400">¥</span>
                        <span className="text-gray-800 font-black text-xl">{item.price.toLocaleString()}</span>
                    </div>
                    {normalize && (
                        <div className="mt-2 text-right">
                            <span className="text-emerald-600 font-bold text-sm">
                                (¥{unitPriceDisplay.value} {unitPriceDisplay.label})
                            </span>
                        </div>
                    )}
                </div>

                <div>
                    <span className="text-xs font-bold text-gray-500 ml-1">購入先</span>
                    <div className="bg-[#f0f0f0] rounded-2xl px-6 py-3 text-gray-700 font-bold overflow-hidden text-ellipsis whitespace-nowrap">
                        {item.store}
                    </div>
                </div>
            </div>
        </motion.div>
    );
};

export default SearchIngredientPage;
