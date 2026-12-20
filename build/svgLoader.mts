import fs from 'fs/promises'
import type { Plugin } from 'vite'
import { compileTemplate } from '@vue/compiler-sfc'

export function svgLoader(): Plugin {
  return {
    name: 'svg-loader',
    enforce: 'pre',

    async load(id) {
      if (!/\.svg(\?component)?$/.test(id)) {
        return
      }

      const path = id.replace(/\?component$/, '')
      const svg = await fs.readFile(path, 'utf-8')

      const { code, errors } = compileTemplate({
        source: svg,
        filename: path,
        id: JSON.stringify(id),
        transformAssetUrls: false
      })

      if (errors.length) {
        this.error(
          errors
            .map((error) => (typeof error === 'string' ? error : error.message))
            .join('\n')
        )
      }

      return `${code}\nexport default { render }`
    }
  }
}
