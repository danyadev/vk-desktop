import fs from 'fs/promises'
import path from 'path'

export async function collectUnusedCssVariables() {
  const variables = new Set<string>()
  const usedVariables = new Set<string>()
  const schemesPrefix = path.join('assets', 'schemes') + path.sep

  const allFileNames = await fs.readdir('./src', { recursive: true })
  const fileNames = allFileNames.filter((name) => /\.(ts|tsx|css)$/.test(name))

  await Promise.all(
    fileNames.map(async (fileName) => {
      const content = await fs.readFile(path.join('./src', fileName), 'utf-8')
      const target = fileName.startsWith(schemesPrefix) ? variables : usedVariables

      for (const variable of content.match(/--vkui--[\w-]+/g) ?? []) {
        target.add(variable)
      }
    })
  )

  return [...variables].filter((variable) => !usedVariables.has(variable))
}
