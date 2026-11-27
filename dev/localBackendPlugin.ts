// Supabase 키 없이 `npm run dev` 만으로 여러 탭에서 돌려 볼 수 있게 해 주는 Vite 플러그인.
//   POST /__local/rpc/<함수>   → PGlite 에서 같은 SQL 함수를 실행
//   GET  /__local/events       → 변경이 생길 때마다 알림 (Supabase Realtime 대역)
// 개발 서버에서만 동작하고, 빌드 결과물에는 들어가지 않습니다.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { createLocalDb, type LocalDb } from './localDb.ts'

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (chunk) => (data += chunk))
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

export function localBackendPlugin(): Plugin {
  let dbPromise: Promise<LocalDb> | null = null
  const listeners = new Set<ServerResponse>()

  const notify = () => {
    for (const res of listeners) res.write(`data: tick\n\n`)
  }

  return {
    name: 'launchgo-local-backend',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__local/events', (req, res) => {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        })
        res.write(`data: hello\n\n`)
        listeners.add(res)
        req.on('close', () => listeners.delete(res))
      })

      server.middlewares.use('/__local/rpc', async (req, res) => {
        res.setHeader('Content-Type', 'application/json')
        try {
          const fn = (req.url ?? '').replace(/^\//, '').split('?')[0]
          const args = JSON.parse((await readBody(req)) || '{}')
          dbPromise ??= createLocalDb()
          const db = await dbPromise
          const data = await db.rpc(fn, args)
          res.end(JSON.stringify({ data }))
          if (fn !== 'get_room') notify()
        } catch (error) {
          res.statusCode = 400
          res.end(JSON.stringify({ error: { message: error instanceof Error ? error.message : String(error) } }))
        }
      })
    },
  }
}
