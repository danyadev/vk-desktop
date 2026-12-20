declare module '*.svg' {
  import { FunctionalComponent, SVGAttributes } from 'vue'

  const src: FunctionalComponent<SVGAttributes>

  // @ts-expect-error Переопределяем экспорт для svg файлов
  // eslint-disable-next-line import-x/no-default-export, import-x/no-unused-modules
  export default src
}
