const { defineConfig } = require('vite');
const react = require('@vitejs/plugin-react');
const path = require('path');

module.exports = defineConfig({
  plugins: [react()],
  base: '/',
  root: path.resolve(__dirname, '.'),
  publicDir: path.resolve(__dirname, 'public'),
  build: {
    outDir: path.resolve(__dirname, 'dist-pkg'),
    emptyOutDir: true,
    minify: false,  // Disable minification for debugging
    rollupOptions: {
      input: path.resolve(__dirname, 'index.html'),
    },
  },
});
