import React from 'react';
import { motion } from 'framer-motion';
import FocusLock from 'react-focus-lock';
import { cn } from '@/lib/utils';

type ModalDialogProps = {
    /** 見出しの id */
    labelledBy: string;
    /** Esc キーと背景を押したときに閉じる。省くと、中のボタンでだけ閉じる */
    onClose?: () => void;
    className?: string;
    children: React.ReactNode;
};

/**
 * 画面に重ねる確認画面。AnimatePresence の中で使う。
 * 最初のボタンにフォーカスするため、Enter キーでそのまま実行できる。
 */
const ModalDialog: React.FC<ModalDialogProps> = ({ labelledBy, onClose, className, children }) => (
    <div
        className="fixed inset-0 z-modal flex items-center justify-center p-4"
        onKeyDown={(e) => {
            if (e.key === 'Escape') onClose?.();
            // 開くときに押した Enter が押されたままでも、続けて実行しない
            if (e.key === 'Enter' && e.repeat) e.preventDefault();
        }}
    >
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
        <FocusLock returnFocus className="relative flex w-full justify-center">
            <motion.div
                role="dialog"
                aria-modal="true"
                aria-labelledby={labelledBy}
                initial={{ scale: 0.9, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.9, opacity: 0, y: 20 }}
                className={cn('relative w-full max-w-lg overflow-hidden rounded-[2.5rem] bg-white shadow-2xl', className)}
            >
                {children}
            </motion.div>
        </FocusLock>
    </div>
);

export default ModalDialog;
