import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'
import tailwindcss from '@tailwindcss/vite'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // .env.local などの VITE_ で始まる値を読む（設定ファイルでは自動で読み込まれないため）
  const env = loadEnv(mode, __dirname)
  const extraHosts = (env.VITE_ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean)

  return {
    plugins: [react(), tsconfigPaths(), tailwindcss()],
    server: {
      // 同じネットワークの機器から接続させない（Vite 5 には、外部に公開した開発サーバーで任意のコードを
      // 実行される脆弱性がある: GHSA-p4f5-76q4-ffq7）。コンテナ内だけは --host 0.0.0.0 を付けて起動する
      host: 'localhost',
      port: 3000,
      // DNS リバインディング攻撃を防ぐため localhost のみ許可
      // トンネル経由でアクセスする場合は .env.local の VITE_ALLOWED_HOSTS にホスト名を追加する
      allowedHosts: ['localhost', '127.0.0.1', ...extraHosts],
      /* 
      proxy: {
        '/api': {
          target: 'http://localhost:5000',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
      */
    },
  }
})
