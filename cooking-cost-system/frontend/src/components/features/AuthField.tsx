import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

type AuthFieldProps = React.ComponentPropsWithoutRef<'input'> & {
    id: string;
    label: string;
    error?: string;
    /** type="password" の欄に、表示を切り替えるボタンを付ける */
    revealable?: boolean;
};

/** ログイン・アカウント作成の入力欄（ラベル、入力欄、エラー文）。ref は react-hook-form の register が使う。 */
const AuthField = React.forwardRef<HTMLInputElement, AuthFieldProps>(function AuthField(
    { id, label, error, revealable = false, type, ...props },
    ref,
) {
    const [isRevealed, setIsRevealed] = useState(false);

    return (
        <div className="space-y-1">
            <Label htmlFor={id} className="block pl-1 leading-5 font-bold text-black">{label}</Label>
            <div className="relative">
                <Input
                    ref={ref}
                    id={id}
                    type={isRevealed ? 'text' : type}
                    className={cn(
                        'h-auto border-gray-400 bg-[#BFBFBF]/50 px-4 py-3 text-base text-black placeholder:text-gray-500 max-sm:placeholder:text-xs md:text-base',
                        'focus-visible:border-gray-400 focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-blue-400',
                        'aria-invalid:border-red-500 aria-invalid:ring-0 aria-invalid:focus-visible:ring-2',
                        revealable && 'pr-12',
                    )}
                    aria-invalid={!!error}
                    aria-describedby={error ? `${id}-error` : undefined}
                    {...props}
                />
                {revealable && (
                    <Button
                        type="button"
                        variant="ghost"
                        className="absolute inset-y-0 right-0 h-auto w-12 border-0 p-0 text-gray-600 hover:bg-transparent"
                        onClick={() => setIsRevealed(prev => !prev)}
                        aria-label={`${label}を表示`}
                        aria-pressed={isRevealed}
                    >
                        {isRevealed ? <Eye className="size-6" aria-hidden="true" /> : <EyeOff className="size-6" aria-hidden="true" />}
                    </Button>
                )}
            </div>
            <AnimatePresence>
                {error && (
                    <motion.p
                        id={`${id}-error`}
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="mt-1 pl-1 text-xs text-red-700"
                    >
                        {error}
                    </motion.p>
                )}
            </AnimatePresence>
        </div>
    );
});

export default AuthField;
