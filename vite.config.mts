/// <reference types="vitest/config" />
import vueJsx from '@vitejs/plugin-vue-jsx'
import { defineConfig, type UserConfig } from 'vite'
import electron from 'vite-plugin-electron'
import electronRenderer from 'vite-plugin-electron-renderer'
import { collectUnusedCssVariables } from './build/collectUnusedCssVariables.mts'
import { svgLoader } from './build/svgLoader.mts'

// eslint-disable-next-line import-x/no-unused-modules
export default defineConfig(async ({ mode }) => ({
  build: {
    target: ['chrome108', 'node16'],
    modulePreload: {
      polyfill: false
    },
    outDir: 'app/dist',
    reportCompressedSize: false
  },
  resolve: {
    tsconfigPaths: true
  },
  define: {
    __VUE_OPTIONS_API__: false,
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false,
    __IS_MACOS__: process.platform === 'darwin'
  },
  plugins: [
    vueJsx({
      include: /\.tsx$/
    }),
    svgLoader(),
    electron({
      entry: 'main-process/index.ts',
      vite: {
        build: {
          target: 'node16',
          outDir: 'app',
          reportCompressedSize: false,
          rolldownOptions: {
            output: {
              codeSplitting: false
            }
          }
        }
      }
    }),
    electronRenderer()
  ],
  css: {
    transformer: mode === 'production' ? 'lightningcss' : undefined,
    lightningcss: {
      unusedSymbols: mode === 'production' ? await collectUnusedCssVariables() : undefined
    }
  },
  test: {
    isolate: false,
    pool: 'threads'
  }
}) satisfies UserConfig)
