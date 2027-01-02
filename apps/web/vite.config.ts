import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

function escapeHtmlAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function seoHtmlTransformPlugin(mode: string): Plugin {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const siteUrl = (
    env.VITE_SITE_URL || 'https://nextrate.sayedmahtab3.workers.dev'
  )
    .trim()
    .replace(/\/+$/, '');
  const gscToken = (env.VITE_GSC_VERIFICATION || '').trim();
  const cfToken = (env.VITE_CF_ANALYTICS_TOKEN || '').trim();

  return {
    name: 'nextrate-seo-html-transform',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        let out = html.replace(/%VITE_SITE_URL%/g, siteUrl);

        const gscTag = gscToken
          ? `<meta name="google-site-verification" content="${escapeHtmlAttr(gscToken)}" />`
          : '';
        out = out.replace('<!-- GSC_VERIFICATION_SLOT -->', gscTag);

        const cfTag = cfToken
          ? `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${escapeHtmlAttr(cfToken)}"}'></script>`
          : '';
        out = out.replace('<!-- CF_ANALYTICS_SLOT -->', cfTag);

        return out;
      },
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    seoHtmlTransformPlugin(mode),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        cleanupOutdatedCaches: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [
          /^\/api\//,
          /^\/auth\//,
          /[?&]code=/,
          /[?&]error=/,
          /[?&]error_description=/,
          /^\/\.well-known\//,
          /^\/robots\.txt$/,
          /^\/sitemap\.xml$/,
          /^\/llms\.txt$/,
          /^\/og-image\.png$/,
          /^\/google[a-z0-9]+\.html$/,
        ],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.startsWith('/api/') ||
              url.pathname.startsWith('/auth/') ||
              url.searchParams.has('code') ||
              url.searchParams.has('error'),
            handler: 'NetworkOnly',
          },
          {
            urlPattern:
              /^https:\/\/([^.]+\.)?(binance\.vision|coinbase\.com|jsdelivr\.net|currency-api\.pages\.dev|polymarket\.com|supabase\.co|accounts\.google\.com|razorpay\.com|sentry\.io|cloudflareinsights\.com)\/.*/i,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    minify: 'esbuild',
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: {
          charts: ['lightweight-charts'],
          quant: ['trading-signals', 'indicatorts', 'technicalindicators'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
}));
