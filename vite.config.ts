import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function cspPlugin(useProxy: boolean): Plugin {
  const connectSrc = useProxy
    ? "'self' https://api.emailjs.com"
    : "'self' https://generativelanguage.googleapis.com https://api.emailjs.com";

  return {
    name: 'yearlin-csp',
    transformIndexHtml(html) {
      return html.replace('%CONNECT_SRC%', connectSrc);
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const useProxy = env.VITE_USE_PROXY === 'true';
  return {
    plugins: [react(), cspPlugin(useProxy)],
    esbuild: mode === 'production' ? { drop: ['console', 'debugger'] } : undefined,
    build: {
      target: 'es2020',
      minify: 'esbuild',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (
              id.includes('node_modules/recharts') ||
              id.includes('node_modules/d3-') ||
              id.includes('node_modules/victory-vendor')
            ) {
              return 'recharts';
            }
          },
        },
      },
    },
  };
});
