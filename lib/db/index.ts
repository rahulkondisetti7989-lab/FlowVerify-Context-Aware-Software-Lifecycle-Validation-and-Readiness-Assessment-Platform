import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import type { ProjectRecord } from '@/lib/db/schema'
import { getPrimaryLocalUserId } from '@/lib/local-auth'
import { writeJsonAtomically } from '@/lib/atomic-json'

const dataDirectory = path.join(process.cwd(), 'data')
const dataFile = path.join(dataDirectory, 'projects.json')
const metricSchema = z.object({
  codeQuality: z.number().int().min(0).max(100),
  functionalCompleteness: z.number().int().min(0).max(100),
  apiHealth: z.number().int().min(0).max(100),
  testingReadiness: z.number().int().min(0).max(100),
  documentationHealth: z.number().int().min(0).max(100),
  developmentProgress: z.number().int().min(0).max(100),
})
const storedProjectSchema = z.object({
  id: z.string().uuid(),
  ownerUserId: z.string().uuid().optional(),
  name: z.string(),
  repository: z.string(),
  methodology: z.enum(['Agile', 'Waterfall', 'V-Model']),
  phase: z.enum(['Planning', 'Design', 'Development', 'Testing', 'Deployment']),
  owner: z.string(),
  status: z.enum(['In progress', 'At risk', 'On track']),
  metrics: metricSchema,
  findings: z.array(z.string()),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})

const globalForStore = globalThis as typeof globalThis & {
  flowVerifyStoreQueue?: Promise<void>
}

function serialized<T>(operation: () => Promise<T>): Promise<T> {
  const result = (globalForStore.flowVerifyStoreQueue ?? Promise.resolve()).then(operation)
  globalForStore.flowVerifyStoreQueue = result.then(() => undefined, () => undefined)
  return result
}

async function readProjects(): Promise<ProjectRecord[]> {
  await mkdir(dataDirectory, { recursive: true })

  let contents: string
  try {
    contents = await readFile(dataFile, 'utf8')
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
    try {
      await writeFile(dataFile, '[]\n', { encoding: 'utf8', flag: 'wx' })
      contents = '[]\n'
    } catch (createError) {
      if (!(createError instanceof Error && 'code' in createError && createError.code === 'EEXIST')) throw createError
      contents = await readFile(dataFile, 'utf8')
    }
  }

  let json: unknown
  try {
    json = JSON.parse(contents)
  } catch (error) {
    throw new Error('The local project database contains invalid JSON.', { cause: error })
  }

  const parsed = z.array(storedProjectSchema).safeParse(json)
  if (!parsed.success) {
    throw new Error('The local project database has an invalid project record.', { cause: parsed.error })
  }

  const legacyOwnerId = await getPrimaryLocalUserId()
  const migrated = parsed.data.map((project) => ({
    ...project,
    ownerUserId: project.ownerUserId ?? legacyOwnerId ?? '',
    createdAt: new Date(project.createdAt),
    updatedAt: new Date(project.updatedAt),
  }))
  if (migrated.some((project) => !project.ownerUserId)) {
    throw new Error('Legacy projects cannot be assigned because no local account exists.')
  }
  if (parsed.data.some((project) => !project.ownerUserId)) await writeProjects(migrated)
  return migrated
}

async function writeProjects(projects: ProjectRecord[]): Promise<void> {
  await mkdir(dataDirectory, { recursive: true })
  await writeJsonAtomically(dataFile, `${JSON.stringify(projects, null, 2)}\n`)
}

export function listProjects(ownerUserId: string): Promise<ProjectRecord[]> {
  return serialized(async () => (await readProjects())
    .filter((project) => project.ownerUserId === ownerUserId)
    .sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime()))
}

export function getProject(id: string, ownerUserId: string): Promise<ProjectRecord | undefined> {
  return serialized(async () => (await readProjects()).find((project) => project.id === id && project.ownerUserId === ownerUserId))
}

export function createProject(
  input: Omit<ProjectRecord, 'id' | 'ownerUserId' | 'createdAt' | 'updatedAt' | 'findings'>,
  ownerUserId: string,
): Promise<ProjectRecord> {
  return serialized(async () => {
    const now = new Date()
    const project: ProjectRecord = {
      id: randomUUID(),
      ownerUserId,
      ...input,
      findings: [],
      createdAt: now,
      updatedAt: now,
    }
    const projects = await readProjects()
    projects.push(project)
    await writeProjects(projects)
    return project
  })
}

export function updateProject(
  id: string,
  ownerUserId: string,
  updates: Partial<Pick<ProjectRecord, 'name' | 'repository' | 'methodology' | 'phase' | 'owner' | 'status' | 'metrics'>>,
): Promise<ProjectRecord | undefined> {
  return serialized(async () => {
    const projects = await readProjects()
    const project = projects.find((item) => item.id === id && item.ownerUserId === ownerUserId)
    if (!project) return undefined

    Object.assign(project, updates, { updatedAt: new Date() })
    await writeProjects(projects)
    return project
  })
}

export function deleteProject(id: string, ownerUserId: string): Promise<boolean> {
  return serialized(async () => {
    const projects = await readProjects()
    const remaining = projects.filter((project) => project.id !== id || project.ownerUserId !== ownerUserId)
    if (remaining.length === projects.length) return false
    await writeProjects(remaining)
    return true
  })
}
