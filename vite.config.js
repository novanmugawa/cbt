
import { defineConfig } from 'vite';

export default defineConfig({
    // Alamat dasar aplikasi
    base: '/',

    // Folder sumber aplikasi
    publicDir: 'public',

    // Konfigurasi server pengembangan
    server: {
        host: '0.0.0.0',
        port: 5173,
        open: true
    },

    // Konfigurasi hasil build produksi
    build: {
        outDir: 'dist',
        assetsDir: 'assets',
        sourcemap: false,
        minify: 'esbuild',
        emptyOutDir: true
    },

    // Konfigurasi pemrosesan file
    resolve: {
        alias: {
            '@': '/src'
        }
    }
});
