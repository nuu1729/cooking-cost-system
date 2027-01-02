import React from 'react';
import { Button } from '@/components/ui/button';

/** 読み込みに失敗したときの表示。登録が0件のときの「ありません」と区別する */
const LoadError: React.FC<{ onRetry: () => void }> = ({ onRetry }) => (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-10 text-center text-sm text-gray-700 not-italic">
        <p>読み込めませんでした。通信の状態を確かめて、もう一度お試しください。</p>
        <Button type="button" variant="outline" className="h-11 px-5" onClick={onRetry}>再読み込み</Button>
    </div>
);

export default LoadError;
