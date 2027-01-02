import axios, { AxiosResponse, AxiosError } from 'axios';
import toast from 'react-hot-toast';
import { waitForServerWake } from './serverWake';
import { trackSlowRequests } from './slowRequests';

declare module 'axios' {
    interface AxiosRequestConfig {
        /** 画面側でエラーを表示するため、共通のエラー通知を出さない */
        skipErrorToast?: boolean;
    }
}

// APIベースURL設定
if (import.meta.env.PROD && !import.meta.env.VITE_API_URL) {
    console.warn('[client] VITE_API_URL が設定されていません。本番環境では必ず設定してください。');
}

const API_BASE_URL = import.meta.env.VITE_ENABLE_MOCK === 'true'
    ? '/api'
    : (import.meta.env.VITE_API_URL || 'http://localhost:3001/api');

// Axiosインスタンス作成
const apiClient = axios.create({
    baseURL: API_BASE_URL,
    // 停止中のサーバーが起動するまで約1分かかるため、それより長く待つ
    timeout: 90000,
    headers: {
        'Content-Type': 'application/json',
    },
});

apiClient.defaults.adapter = waitForServerWake(axios.getAdapter(apiClient.defaults.adapter));
trackSlowRequests(apiClient);

// エラーメッセージ取得
const getErrorMessage = (error: AxiosError): string => {
    if (error.response?.data) {
        const data = error.response.data as any;
        return data.message || data.error || 'API エラーが発生しました';
    }
    
    if (error.request) {
        return 'サーバーに接続できませんでした';
    }
    
    return error.message || '不明なエラーが発生しました';
};

const SENSITIVE_KEYS = ['password', 'currentPassword', 'newPassword', 'token'];

function sanitizeForLog(data: unknown): unknown {
    if (!data || typeof data !== 'object') return data;
    return Object.fromEntries(
        Object.entries(data as Record<string, unknown>).map(([k, v]) =>
            SENSITIVE_KEYS.some(f => k.toLowerCase().includes(f.toLowerCase()))
                ? [k, '[MASKED]']
                : [k, v]
        )
    );
}

// リクエストインターセプター
apiClient.interceptors.request.use(
    (config) => {
        const token = localStorage.getItem('authToken');
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        if (import.meta.env.DEV) {
            console.log(`🚀 API Request: ${config.method?.toUpperCase()} ${config.url}`, sanitizeForLog(config.data));
        }

        return config;
    },
    (error) => {
        console.error('Request Error:', error);
        return Promise.reject(error);
    }
);

// レスポンスインターセプター
apiClient.interceptors.response.use(
    (response: AxiosResponse) => {
        if (import.meta.env.DEV) {
            console.log(`✅ API Response: ${response.config.method?.toUpperCase()} ${response.config.url}`, response.data);
        }
        return response;
    },
    (error: AxiosError) => {
        const errorMessage = getErrorMessage(error);
        
        console.error('API Error:', {
            url: error.config?.url,
            method: error.config?.method,
            status: error.response?.status,
            message: errorMessage,
            data: error.response?.data,
        });
        
        const url = error.config?.url ?? '';
        // ログイン前の操作と、起動時のセッション確認（App.tsx で処理）では、ログイン画面へ移動しない
        const isPublicOrSessionCheck = ['login', 'register', 'verify-email', 'resend-verification', 'me', 'status']
            .some(path => url.includes(`auth/${path}`));

        if (error.response?.status === 401 && !isPublicOrSessionCheck) {
            localStorage.removeItem('authToken');
            window.location.href = '/login?expired=1';
            return Promise.reject(error);
        }

        // API のエラーはここで通知する。画面側でも通知すると二重に表示される。
        // 同じ内容が同時に起きたときは、id が同じなので1件にまとまる。
        // 認証系（ログイン・登録・アカウント設定）は、画面内にエラーを表示するため除外する。
        if (!url.includes('auth/') && !error.config?.skipErrorToast) {
            toast.error(errorMessage, { id: errorMessage });
        }
        
        return Promise.reject(error);
    }
);

export default apiClient;
