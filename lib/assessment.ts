export const DIMENSION_LABELS = {
  codeQuality: 'Code quality',
  functionalCompleteness: 'Functional completeness',
  apiHealth: 'API health',
  testingReadiness: 'Testing readiness',
  documentationHealth: 'Documentation health',
  developmentProgress: 'Development progress',
} as const

export type DimensionKey = keyof typeof DIMENSION_LABELS
export type Methodology = 'Agile' | 'Waterfall' | 'V-Model'
export type ProjectPhase = 'Planning' | 'Design' | 'Development' | 'Testing' | 'Deployment'
export type EngineeringMetrics = Record<DimensionKey, number>

export const DEFAULT_METRICS: EngineeringMetrics = {
  codeQuality: 68,
  functionalCompleteness: 72,
  apiHealth: 64,
  testingReadiness: 58,
  documentationHealth: 61,
  developmentProgress: 46,
}

const WEIGHTS: Record<Methodology, EngineeringMetrics> = {
  Agile: {
    codeQuality: 0.22,
    functionalCompleteness: 0.2,
    apiHealth: 0.12,
    testingReadiness: 0.18,
    documentationHealth: 0.1,
    developmentProgress: 0.18,
  },
  Waterfall: {
    codeQuality: 0.17,
    functionalCompleteness: 0.2,
    apiHealth: 0.12,
    testingReadiness: 0.2,
    documentationHealth: 0.18,
    developmentProgress: 0.13,
  },
  'V-Model': {
    codeQuality: 0.17,
    functionalCompleteness: 0.18,
    apiHealth: 0.12,
    testingReadiness: 0.24,
    documentationHealth: 0.14,
    developmentProgress: 0.15,
  },
}

const PHASE_GATES: Record<ProjectPhase, Partial<Record<DimensionKey, number>>> = {
  Planning: { functionalCompleteness: 55, documentationHealth: 45, developmentProgress: 20 },
  Design: { functionalCompleteness: 65, apiHealth: 55, documentationHealth: 55 },
  Development: { codeQuality: 65, functionalCompleteness: 60, apiHealth: 55 },
  Testing: { codeQuality: 70, functionalCompleteness: 70, apiHealth: 65, testingReadiness: 70 },
  Deployment: { codeQuality: 75, apiHealth: 75, testingReadiness: 85, documentationHealth: 70, developmentProgress: 90 },
}

export function assessProject(metrics: EngineeringMetrics, methodology: Methodology, phase: ProjectPhase) {
  const weights = WEIGHTS[methodology]
  const quality = Math.round((Object.keys(weights) as DimensionKey[]).reduce((sum, key) => sum + metrics[key] * weights[key], 0))
  const gates = Object.entries(PHASE_GATES[phase]).map(([key, threshold]) => {
    const dimension = key as DimensionKey
    return {
      dimension,
      label: DIMENSION_LABELS[dimension],
      score: metrics[dimension],
      threshold: threshold as number,
      passed: metrics[dimension] >= (threshold as number),
    }
  })
  const compliance = gates.length ? Math.round((gates.filter((gate) => gate.passed).length / gates.length) * 100) : 100
  const readiness = Math.round(quality * 0.45 + compliance * 0.3 + metrics.developmentProgress * 0.25)
  const gaps = (Object.keys(PHASE_GATES[phase]) as DimensionKey[])
    .filter((key) => metrics[key] < PHASE_GATES[phase][key]!)
    .map((key) => DIMENSION_LABELS[key])

  return { quality, compliance, readiness, gates, gaps }
}
