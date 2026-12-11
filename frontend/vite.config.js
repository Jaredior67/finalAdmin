import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// HTTPS dev mode for mobile LAN testing: phones only allow the live camera
// on https:// (or localhost). Start with `npm.cmd run dev:https` (vite --mode https)
// or set HTTPS=true / VITE_HTTPS=true.
const envHttps = process.env.HTTPS === 'true' || process.env.VITE_HTTPS === 'true';

/* Stamped once per production build. The running app compares this id with
   dist/version.json, so a tab left open for days can notice that a newer
   build was deployed instead of silently running week-old JavaScript. */
const buildId = `${Date.now().toString(36)}`;

function buildVersionPlugin() {
  return {
    name: 'fixit-build-version',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '</head>',
        `  <meta name="fixit-build" content="${buildId}" />\n</head>`
      );
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ buildId })
      });
    }
  };
}

export default defineConfig(async ({ mode }) => {
  const enableHttps = envHttps || mode === 'https';
  const httpsPlugins = [];
  if (enableHttps) {
    const { default: basicSsl } = await import('@vitejs/plugin-basic-ssl');
    httpsPlugins.push(basicSsl());
  }
  return {
  base: './',
  define: {
    __BUILD_ID__: JSON.stringify(buildId)
  },
  optimizeDeps: {
    include: ['qrcode'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('react-dom') || id.includes('/react/') || id.includes('\\react\\')) {
            return 'react-vendor';
          }
          if (id.includes('lucide-react')) {
            return 'icons-vendor';
          }
          if (id.includes('html5-qrcode') || id.includes('jsqr')) {
            return 'qr-scanner-vendor';
          }
          if (id.includes('qrcode')) {
            return 'qr-vendor';
          }
          if (id.includes('docx') || id.includes('file-saver')) {
            return 'docx-vendor';
          }
          if (id.includes('jspdf')) {
            return 'pdf-vendor';
          }
          if (id.includes('html2canvas')) {
            return 'canvas-vendor';
          }
          return 'vendor';
        }
      }
    }
  },
  plugins: [
    react(),
    buildVersionPlugin(),
    ...httpsPlugins,
  ],
  server: {
    host: true,      // Listen on all network interfaces (0.0.0.0)
    port: 5173,
    https: enableHttps,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
        secure: false,
      }
    }
  }
  };
})

