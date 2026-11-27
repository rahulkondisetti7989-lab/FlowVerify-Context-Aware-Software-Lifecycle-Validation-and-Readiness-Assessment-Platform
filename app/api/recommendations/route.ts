import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getProject } from '@/lib/db'
import { requireLocalUser } from '@/lib/auth-api'
import { assessProject, DIMENSION_LABELS, type DimensionKey, type Methodology, type ProjectPhase } from '@/lib/assessment'

export const runtime = 'nodejs'
export const maxDuration = 60

const requestSchema = z.object({ projectId: z.string().uuid() })
const ACTION_GUIDANCE: Record<DimensionKey, string> = {
  codeQuality: 'Schedule a focused review, fix the highest-severity maintainability issues, and record the follow-up score.',
  functionalCompleteness: 'Map acceptance criteria to working flows and close the highest-impact incomplete requirement.',
  apiHealth: 'Exercise critical endpoints for contract, error handling, and response-time regressions; document the results.',
  testingReadiness: 'Add automated coverage for the highest-risk user journeys and rerun the suite before advancing.',
  documentationHealth: 'Update setup, architecture, and release notes so another contributor can reproduce the current state.',
  developmentProgress: 'Break remaining work into phase-sized milestones and update completion evidence for each one.',
}

export async function POST(request: Request) {
  const auth = await requireLocalUser(request, 'Sign in to request recommendations.')
  if (!auth.ok) return auth.response
  const parsed = requestSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'A valid project is required.' }, { status: 400 })

  let project
  try {
    project = await getProject(parsed.data.projectId, auth.user.id)
  } catch (error) {
    console.error('Failed to load project for recommendations', error)
    return NextResponse.json({ error: 'Could not load project.' }, { status: 500 })
  }
  if (!project) return NextResponse.json({ error: 'Project not found.' }, { status: 404 })

  const assessment = assessProject(project.metrics, project.methodology as Methodology, project.phase as ProjectPhase)
  const weakestDimensions = (Object.keys(project.metrics) as DimensionKey[])
    .map((key) => ({ key, dimension: DIMENSION_LABELS[key], score: project.metrics[key] }))
    .sort((left, right) => left.score - right.score)
    .slice(0, 3)

  if (process.env.NODE_ENV === 'development') {
    try {
      const response = await fetch('http://127.0.0.1:8001/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ methodology: project.methodology, phase: project.phase, metrics: project.metrics }),
        cache: 'no-store',
        signal: AbortSignal.timeout(45_000),
      })
      const result = await response.json()
      if (!response.ok || typeof result.recommendation !== 'string') throw new Error('Local inference service returned an invalid response.')

      return NextResponse.json({
        recommendation: result.recommendation,
        source: result.source === 'local-llm' ? 'local-llm' : 'rules',
        note: typeof result.note === 'string' ? result.note : `${result.model} · runs locally in this workspace.`,
      })
    } catch (error) {
      console.warn('[FlowVerify] Local Qwen inference unavailable; using score-based recommendations.', error instanceof Error ? error.message : 'Unknown error')
    }
  }

  const gapActions = assessment.gates
    .filter((gate) => !gate.passed)
    .map((gate) => `${gate.label} is ${gate.score}, below the ${gate.threshold} phase gate. ${ACTION_GUIDANCE[gate.dimension]}`)
  const dimensionActions = weakestDimensions.map(({ dimension, key, score }) => `${dimension} is ${score}/100. ${ACTION_GUIDANCE[key]}`)
  const recommendations = [...new Set([...gapActions, ...dimensionActions])].slice(0, 3)
  const recommendation = recommendations.map((item, index) => `${index + 1}. ${item}`).join('\n\n')
  const note = process.env.NODE_ENV === 'development'
    ? 'The local model is unavailable in this session; showing transparent score-based guidance.'
    : 'The local Python model runs in the workspace preview. A separate Python host is required for deployed inference.'

  return NextResponse.json({ recommendation, source: 'rules', note })
}
