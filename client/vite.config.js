import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    proxy: { '/api': process.env.PATHFOLIO_API_TARGET || 'http://localhost:4000' },
  },
});
