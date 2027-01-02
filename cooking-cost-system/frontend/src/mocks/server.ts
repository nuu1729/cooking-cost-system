import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { handlers } from './handlers/index'

export const server = setupServer(
    ...handlers,
    // 保存の前に、サーバーの起動を確かめる通信（src/api/serverWake.ts）
    http.get('*/api/auth/me', () => HttpResponse.json({ success: false, error: 'UNAUTHORIZED' }, { status: 401 })),
)
