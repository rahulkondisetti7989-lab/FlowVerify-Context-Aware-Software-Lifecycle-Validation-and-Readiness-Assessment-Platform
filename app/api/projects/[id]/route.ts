import { NextResponse } from 'next/server'
import { z } from 'zod'
import { deleteProject, updateProject } from '@/lib/db'
import { DEFAULT_METRICS } from '@/lib/assessment'
import { requireLocalUser } from '@/lib/auth-api'

export const runtime = 'nodejs'

const metricSchema = z.object({
  codeQuality: z.number().int().min(0).max(100),
  functionalCompleteness: z.number().int().min(0).max(100),
  apiHealth: z.number().int().min(0).max(100),
  testingReadiness: z.number().int().min(0).max(100),
  documentationHealth: z.number().int().min(0).max(100),
  developmentProgress: z.number().int().min(0).max(100),
})

const projectPatch = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  repository: z.string().trim().max(240).optional(),
  methodology: z.enum(['Agile', 'Waterfall', 'V-Model']).optional(),
  phase: z.enum(['Planning', 'Design', 'Development', 'Testing', 'Deployment']).optional(),
  owner: z.string().trim().max(100).optional(),
  status: z.enum(['In progress', 'At risk', 'On track']).optional(),
  metrics: metricSchema.default(DEFAULT_METRICS).optional(),
})

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireLocalUser(request, 'Sign in to update projects.')
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const parsed = projectPatch.safeParse(await request.json().catch(() => null))
  if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    return NextResponse.json({ error: 'Check the project details and try again.' }, { status: 400 })
  }

  try {
    const project = await updateProject(id, auth.user.id, parsed.data)
    if (!project) return NextResponse.json({ error: 'Project not found.' }, { status: 404 })
    return NextResponse.json(project)
  } catch (error) {
    console.error('Failed to update project', error)
    return NextResponse.json({ error: 'Could not update project.' }, { status: 500 })
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireLocalUser(_request, 'Sign in to delete projects.')
  if (!auth.ok) return auth.response
  const { id } = await context.params
  try {
    const deleted = await deleteProject(id, auth.user.id)
    if (!deleted) return NextResponse.json({ error: 'Project not found.' }, { status: 404 })
    return NextResponse.json({ deleted: true })
  } catch (error) {
    console.error('Failed to delete project', error)
    return NextResponse.json({ error: 'Could not delete project.' }, { status: 500 })
  }
}
