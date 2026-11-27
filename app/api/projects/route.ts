import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createProject, listProjects } from '@/lib/db'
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

const projectInput = z.object({
  name: z.string().trim().min(1).max(120),
  repository: z.string().trim().max(240).default(''),
  methodology: z.enum(['Agile', 'Waterfall', 'V-Model']),
  phase: z.enum(['Planning', 'Design', 'Development', 'Testing', 'Deployment']),
  owner: z.string().trim().max(100).default(''),
  status: z.enum(['In progress', 'At risk', 'On track']).default('In progress'),
  metrics: metricSchema.default(DEFAULT_METRICS),
})

export async function GET(request: Request) {
  const auth = await requireLocalUser(request, 'Sign in to access projects.')
  if (!auth.ok) return auth.response
  try {
    return NextResponse.json(await listProjects(auth.user.id))
  } catch (error) {
    console.error('Failed to load projects', error)
    return NextResponse.json({ error: 'Could not load projects.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const auth = await requireLocalUser(request, 'Sign in to create projects.')
  if (!auth.ok) return auth.response
  const parsed = projectInput.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Check the project details and try again.' }, { status: 400 })

  try {
    const project = await createProject(parsed.data, auth.user.id)
    return NextResponse.json(project, { status: 201 })
  } catch (error) {
    console.error('Failed to create project', error)
    return NextResponse.json({ error: 'Could not create project.' }, { status: 500 })
  }
}
