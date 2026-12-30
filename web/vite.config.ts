import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Link previews need full addresses. Set VITE_SITE_URL to use a different domain.
const site = (process.env.VITE_SITE_URL ?? 'https://tenthousandseasons.com').replace(/\/$/, '')
const absoluteImage = (): Plugin => ({
  name: 'absolute-og-image',
  transformIndexHtml: (html) => html.replace('content="/og.png"', `content="${site}/og.png"`),
})

// Fetch the poster font and the first data file right away, so the poster draws in one go.
const preload = (): Plugin => ({
  name: 'preload-first-paint',
  transformIndexHtml: { order: 'post', handler: (_html, ctx) => {
    const fonts = Object.keys(ctx.bundle ?? {}).filter((f) => /(anybody|libre-franklin).*\.woff2$/.test(f))
    return fonts.map((f) => ({ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `${process.env.VITE_BASE ?? '/'}${f}`, crossorigin: '' }, injectTo: 'head' as const }))
  } },
})

export default defineConfig({ plugins: [react(), absoluteImage(), preload()] })
