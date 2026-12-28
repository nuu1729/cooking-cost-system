import { useSyncExternalStore } from 'react';
import { hasSlowRequests, subscribeSlowRequests } from '../../api/slowRequests';

/** サーバーは15分使わないと停止し、次のアクセスで起動するまで約1分かかる。その間の案内を出す */
const ServerWakeNotice = () => {
    const isSlow = useSyncExternalStore(subscribeSlowRequests, hasSlowRequests);

    return (
        <div role="status" className="pointer-events-none fixed inset-x-0 top-4 z-[9999] flex justify-center px-4">
            {isSlow && (
                <p className="rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg">
                    サーバーを起動しています。1分ほどかかることがあります。
                </p>
            )}
        </div>
    );
};

export default ServerWakeNotice;
