import { randomUUID } from 'node:crypto'
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

export async function writeJsonAtomically(filePath: string, contents: string, mode?: number) {
  await mkdir(path.dirname(filePath), { recursive: true })
  const temporaryFile = `${filePath}.${randomUUID()}.tmp`
  await writeFile(temporaryFile, contents, { encoding: 'utf8', flag: 'wx', ...(mode === undefined ? {} : { mode }) })

  try {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await rename(temporaryFile, filePath)
        return
      } catch (error) {
        const code = error instanceof Error && 'code' in error ? error.code : undefined
        if (process.platform !== 'win32' || !['EPERM', 'EBUSY', 'EACCES'].includes(String(code)) || attempt >= 4) throw error
        await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)))
      }
    }
  } catch (error) {
    try {
      await unlink(temporaryFile)
    } catch (cleanupError) {
      const code = cleanupError instanceof Error && 'code' in cleanupError ? cleanupError.code : undefined
      if (code !== 'ENOENT') throw new AggregateError([error, cleanupError], 'Failed to replace the JSON file and clean up its temporary file.')
    }
    throw error
  }
}
