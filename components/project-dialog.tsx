'use client'

import { useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { DEFAULT_METRICS, DIMENSION_LABELS, type EngineeringMetrics, type Methodology, type ProjectPhase } from '@/lib/assessment'
import type { Project } from '@/components/flowverify-dashboard'

const dimensions = Object.keys(DIMENSION_LABELS) as (keyof EngineeringMetrics)[]

export function ProjectDialog({
  project,
  onClose,
  onSave,
}: {
  project: Project | null
  onClose: () => void
  onSave: (payload: Record<string, unknown>, id?: string) => Promise<void>
}) {
  const [name, setName] = useState(project?.name ?? '')
  const [repository, setRepository] = useState(project?.repository ?? '')
  const [methodology, setMethodology] = useState<Methodology>((project?.methodology as Methodology) ?? 'Agile')
  const [phase, setPhase] = useState<ProjectPhase>((project?.phase as ProjectPhase) ?? 'Development')
  const [owner, setOwner] = useState(project?.owner ?? '')
  const [status, setStatus] = useState((project?.status as 'In progress' | 'At risk' | 'On track') ?? 'In progress')
  const [metrics, setMetrics] = useState<EngineeringMetrics>(project?.metrics ?? DEFAULT_METRICS)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await onSave({ name, repository, methodology, phase, owner, status, metrics }, project?.id)
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this project.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="project-modal" role="dialog" aria-modal="true" aria-labelledby="project-form-title">
        <div className="modal-heading">
          <div><span className="eyebrow">PROJECT WORKSPACE</span><h2 id="project-form-title">{project ? 'Update project' : 'Create a project'}</h2><p>Set the SDLC and baseline engineering signals.</p></div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close project form"><X /></button>
        </div>
        <form onSubmit={submit}>
          <div className="form-grid">
            <label className="form-field form-wide">Project name<input autoFocus required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Atlas payments API" /></label>
            <label className="form-field">Repository<input maxLength={240} value={repository} onChange={(event) => setRepository(event.target.value)} placeholder="github.com/team/project" /></label>
            <label className="form-field">Project lead<input maxLength={100} value={owner} onChange={(event) => setOwner(event.target.value)} placeholder="Name" /></label>
            <label className="form-field">SDLC methodology<select value={methodology} onChange={(event) => setMethodology(event.target.value as Methodology)}><option>Agile</option><option>Waterfall</option><option>V-Model</option></select></label>
            <label className="form-field">Current phase<select value={phase} onChange={(event) => setPhase(event.target.value as ProjectPhase)}>{['Planning', 'Design', 'Development', 'Testing', 'Deployment'].map((item) => <option key={item}>{item}</option>)}</select></label>
            {project && <label className="form-field form-wide">Project status<select value={status} onChange={(event) => setStatus(event.target.value as typeof status)}><option>In progress</option><option>At risk</option><option>On track</option></select></label>}
          </div>
          <div className="metric-editor-heading"><div><span className="eyebrow">ENGINEERING QUALITY DIMENSIONS</span><p>Scores are self-reported baselines (0–100).</p></div><span className="score-hint">{Object.values(metrics).length} signals</span></div>
          <div className="metric-editor">
            {dimensions.map((key) => <label className="slider-field" key={key}><span>{DIMENSION_LABELS[key]}</span><strong>{metrics[key]}</strong><input aria-label={DIMENSION_LABELS[key]} type="range" min="0" max="100" value={metrics[key]} onChange={(event) => setMetrics({ ...metrics, [key]: Number(event.target.value) })} /></label>)}
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="modal-actions"><button className="button button-quiet" type="button" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : project ? 'Save changes' : 'Create project'}</button></div>
        </form>
      </section>
    </div>
  )
}
