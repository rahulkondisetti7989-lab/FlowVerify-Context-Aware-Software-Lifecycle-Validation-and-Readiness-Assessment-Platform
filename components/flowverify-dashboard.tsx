'use client'

import { useMemo, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, BookOpenCheck, Boxes, Check, ChevronDown, CircleHelp, ClipboardCheck, Code2, Command, FileCode2, FileText, FlaskConical, Gauge, GitBranch, Layers3, Lightbulb, LoaderCircle, LogOut, Plus, Search, ShieldCheck, Sparkles, Target, Trash2, TriangleAlert, UserRound, X } from 'lucide-react'
import { assessProject, DIMENSION_LABELS, type DimensionKey, type Methodology, type ProjectPhase } from '@/lib/assessment'
import { ProjectDialog } from '@/components/project-dialog'
import { ProfileDialog } from '@/components/profile-dialog'
import type { LocalUser } from '@/lib/local-auth'

export type Project = {
  id: string
  name: string
  repository: string
  methodology: Methodology
  phase: ProjectPhase
  owner: string
  status: 'In progress' | 'At risk' | 'On track'
  metrics: Record<DimensionKey, number>
  findings: string[]
  createdAt: string
  updatedAt: string
}

type View = 'Overview' | 'Projects' | 'SDLC guidance'
const fetcher = async (url: string) => {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Could not connect to FlowVerify.')
  return response.json()
}
const nav = [
  { title: 'Overview', icon: Gauge },
  { title: 'Projects', icon: Boxes },
  { title: 'SDLC guidance', icon: BookOpenCheck },
] as const
const dimensions = Object.keys(DIMENSION_LABELS) as DimensionKey[]
const methodologyNotes = [
  { name: 'Agile', code: '01', description: 'Iterative delivery with frequent feedback and continuous quality checks.', tags: 'Sprints · Incremental releases' },
  { name: 'Waterfall', code: '02', description: 'Sequential phases with explicit documentation and phase exit criteria.', tags: 'Gated phases · Change control' },
  { name: 'V-Model', code: '03', description: 'Verification and validation activities mapped to each development stage.', tags: 'Test traceability · Validation' },
]

function ScoreRing({ value, label, size = 'normal' }: { value: number; label: string; size?: 'normal' | 'large' }) {
  return <div className={`score-ring ${size}`} style={{ '--score': `${value}%` } as React.CSSProperties} aria-label={`${label}: ${value} percent`}><div className="score-ring-center"><strong>{value}</strong><span>/ 100</span></div></div>
}

function BrandMark() {
  return <div className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></div>
}

export function FlowVerifyDashboard({ user, onUserUpdated, onSignOut }: {
  user: LocalUser
  onUserUpdated: (user: LocalUser) => void
  onSignOut: () => Promise<void>
}) {
  const projectsKey = `/api/projects?workspace=${encodeURIComponent(user.id)}`
  const { data, error, isLoading, mutate } = useSWR<Project[]>(projectsKey, fetcher, { revalidateOnFocus: false })
  const { mutate: globalMutate } = useSWRConfig()
  const [view, setView] = useState<View>('Overview')
  const [query, setQuery] = useState('')
  const [methodFilter, setMethodFilter] = useState('All methodologies')
  const [statusFilter, setStatusFilter] = useState('All status')
  const [dialog, setDialog] = useState<'create' | 'edit' | null>(null)
  const [editing, setEditing] = useState<Project | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [recommendation, setRecommendation] = useState('')
  const [recommendationSource, setRecommendationSource] = useState<'local-llm' | 'rules' | ''>('')
  const [recommendationNote, setRecommendationNote] = useState('')
  const [recommendationError, setRecommendationError] = useState('')
  const [generating, setGenerating] = useState(false)
  const [toast, setToast] = useState('')
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [profileDialogOpen, setProfileDialogOpen] = useState(false)

  const projects = data ?? []
  const selected = projects.find((project) => project.id === selectedId) ?? projects[0] ?? null
  const filtered = useMemo(() => projects.filter((project) => {
    const matchesQuery = `${project.name} ${project.repository} ${project.owner}`.toLowerCase().includes(query.toLowerCase())
    return matchesQuery && (methodFilter === 'All methodologies' || project.methodology === methodFilter) && (statusFilter === 'All status' || project.status === statusFilter)
  }), [projects, query, methodFilter, statusFilter])
  const assessments = projects.map((project) => assessProject(project.metrics, project.methodology, project.phase))
  const averageQuality = assessments.length ? Math.round(assessments.reduce((sum, item) => sum + item.quality, 0) / assessments.length) : 0
  const averageCompliance = assessments.length ? Math.round(assessments.reduce((sum, item) => sum + item.compliance, 0) / assessments.length) : 0
  const averageReadiness = assessments.length ? Math.round(assessments.reduce((sum, item) => sum + item.readiness, 0) / assessments.length) : 0
  const attentionCount = assessments.filter((item) => item.readiness < 65).length

  function openCreate() { setEditing(null); setDialog('create') }
  function openEdit(project: Project) { setEditing(project); setDialog('edit') }
  function notify(message: string) { setToast(message); window.setTimeout(() => setToast(''), 3200) }

  async function signOut() {
    try {
      await onSignOut()
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'Could not sign out.')
    }
  }

  async function saveProject(payload: Record<string, unknown>, id?: string) {
    const response = await fetch(id ? `/api/projects/${id}` : '/api/projects', {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error ?? 'Could not save project.')
    await mutate()
    await globalMutate(projectsKey)
    if (!id) {
      setSelectedId(result.id)
      setView('Projects')
    }
    notify(id ? 'Project updated.' : 'Project created.')
  }

  async function deleteProject(project: Project) {
    if (!window.confirm(`Delete “${project.name}”? This cannot be undone.`)) return
    const response = await fetch(`/api/projects/${project.id}`, { method: 'DELETE' })
    if (!response.ok) { notify('Could not delete project.'); return }
    await mutate()
    setSelectedId(null)
    setRecommendation('')
    setRecommendationSource('')
    setRecommendationNote('')
    notify('Project deleted.')
  }

  async function generateRecommendations(project: Project) {
    setGenerating(true)
      setRecommendation('')
      setRecommendationSource('')
      setRecommendationNote('')
      setRecommendationError('')

    try {
      const response = await fetch('/api/recommendations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId: project.id }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Recommendations are unavailable.')
      setRecommendation(result.recommendation)
      setRecommendationSource(result.source)
      setRecommendationNote(result.note ?? '')
    } catch (cause) {
      setRecommendationError(cause instanceof Error ? cause.message : 'Recommendations are unavailable.')
    } finally {
      setGenerating(false)
    }
  }

  function switchView(next: View) { setView(next) }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#overview" onClick={() => switchView('Overview')}><BrandMark /><span className="brand-type">flow<span>verify</span><small>ENGINEERING INTELLIGENCE</small></span></a>
        <div className="workspace-switcher"><div className="workspace-avatar">N</div><span><strong>Northstar studio</strong><small>Engineering workspace</small></span><ChevronDown aria-hidden="true" /></div>
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Primary navigation">{nav.map(({ title, icon: Icon }) => <button key={title} className={`nav-item ${view === title ? 'active' : ''}`} onClick={() => switchView(title)} aria-current={view === title ? 'page' : undefined}><Icon /><span>{title}</span>{title === 'Projects' && <span className="nav-count">{projects.length}</span>}</button>)}</nav>
        <div className="sidebar-label tools-label">ENGINEERING SIGNALS</div>
        <div className="signal-links"><div><Code2 /><span>Code quality</span></div><div><FlaskConical /><span>Testing readiness</span></div><div><FileText /><span>Documentation</span></div></div>
        <div className="sidebar-bottom"><div className="online-indicator"><span /> ASQVF engine online</div><button className="help-link" onClick={() => setView('SDLC guidance')}><CircleHelp /> Help & guidance</button><div className="profile-container"><div className="profile-card"><div className="profile-avatar">{user.avatar}</div><div><strong>{user.displayName}</strong><small>{user.email}</small></div><button className="profile-more" aria-label="Account options" aria-haspopup="menu" aria-expanded={profileMenuOpen} onClick={() => setProfileMenuOpen(!profileMenuOpen)}><ChevronDown /></button></div>{profileMenuOpen && <div className="profile-menu" role="menu"><button role="menuitem" onClick={() => { setProfileMenuOpen(false); setProfileDialogOpen(true) }}><UserRound /> Profile & security</button><button role="menuitem" onClick={signOut}><LogOut /> Sign out</button></div>}</div></div>
      </aside>

      <section className="main-column">
        <header className="topbar"><div className="breadcrumbs"><span>Workspace</span><span>/</span><strong>{view}</strong></div><div className="topbar-actions"><span className="data-status"><span /> LIVE PROJECT DATA</span><button className="icon-button search-shortcut" aria-label="Focus project search" disabled={projects.length === 0} onClick={() => { setView('Projects'); document.getElementById('project-search')?.focus() }}><Search /><kbd>⌘ K</kbd></button><button className="button button-primary top-add" onClick={openCreate}><Plus /> New project</button></div></header>
        <div className="content-area">
          {view === 'SDLC guidance' ? <GuidanceView onCreate={openCreate} /> : <>
            <div className="page-heading"><div><div className="eyebrow"><span className="live-pulse" /> ADAPTIVE SDLC QUALITY VALIDATION FRAMEWORK</div><h1>{view === 'Overview' ? 'Engineering overview' : 'Project portfolio'}<span className="heading-period">.</span></h1><p>{view === 'Overview' ? 'A clear signal on quality, compliance, and what’s ready to ship.' : 'Track engineering quality signals across your projects.'}</p></div><button className="button button-primary mobile-add" onClick={openCreate}><Plus /> New project</button></div>

            {isLoading ? <div className="loading-panel"><LoaderCircle className="spin" /><span>Loading workspace data…</span></div> : error ? <div className="empty-panel"><TriangleAlert /><strong>Couldn’t connect to the project workspace</strong><span>Check the database connection, then retry.</span><button className="button button-quiet" onClick={() => mutate()}>Try again</button></div> : projects.length === 0 ? <EmptyWorkspace onCreate={openCreate} /> : <>
              <div className="metric-cards">
                <SummaryCard label="SOFTWARE QUALITY" value={averageQuality} icon={Code2} color="mint" detail="Weighted by selected SDLC" trend="Quality" />
                <SummaryCard label="SDLC COMPLIANCE" value={averageCompliance} icon={ShieldCheck} color="violet" detail="Current phase gates passed" trend="Compliance" />
                <SummaryCard label="PROJECT READINESS" value={averageReadiness} icon={Target} color="blue" detail="Composite delivery score" trend="Readiness" />
                <div className="summary-card attention-card"><div className="summary-top"><span className="summary-icon amber"><TriangleAlert /></span><span className="summary-label">NEEDS ATTENTION</span><span className="card-menu-dot">···</span></div><div className="summary-value">{attentionCount}<span className="summary-suffix">projects</span></div><div className="summary-detail">Readiness below 65%</div><div className="attention-rail"><span style={{ width: `${projects.length ? Math.round(attentionCount / projects.length * 100) : 0}%` }} /></div></div>
              </div>

              {view === 'Overview' && <div className="insight-row"><div className="insight-banner"><span className="insight-icon"><Sparkles /></span><div><strong>One view of your engineering health</strong><p>ASQVF adapts quality weightings and phase gates to each project’s selected SDLC.</p></div><button className="text-link" onClick={() => setView('SDLC guidance')}>Explore the framework <ArrowRight /></button></div><div className="framework-mini"><div className="framework-orbit"><Layers3 /></div><div><span className="eyebrow">FRAMEWORK</span><strong>ASQVF <span>v1.0</span></strong><small>3 methodologies · 6 dimensions</small></div></div></div>}

              <div className="portfolio-card">
                <div className="section-heading"><div><span className="eyebrow">PORTFOLIO</span><h2>{view === 'Projects' ? 'All projects' : 'Project health'} <span className="count-pill">{projects.length}</span></h2></div><div className="portfolio-actions"><label className="search-box"><Search /><input id="project-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search projects" /></label><label className="sr-only" htmlFor="method-filter">Filter by methodology</label><select id="method-filter" className="filter-select" value={methodFilter} onChange={(event) => setMethodFilter(event.target.value)}><option>All methodologies</option><option>Agile</option><option>Waterfall</option><option>V-Model</option></select><label className="sr-only" htmlFor="status-filter">Filter by status</label><select id="status-filter" className="filter-select status-filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option>All status</option><option>In progress</option><option>At risk</option><option>On track</option></select></div></div>
                <div className="project-table-wrap"><table className="project-table"><thead><tr><th>PROJECT</th><th>METHODOLOGY</th><th>PHASE</th><th>QUALITY</th><th>READINESS</th><th>STATUS</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{filtered.map((project, index) => <ProjectRow key={project.id} project={project} index={index} selected={selected?.id === project.id} onSelect={() => { setSelectedId(project.id); setRecommendation(''); setRecommendationSource(''); setRecommendationNote(''); setRecommendationError('') }} />)}</tbody></table>{filtered.length === 0 && <div className="no-results">No projects match these filters.</div>}</div>
                <div className="table-footer"><span>Showing <strong>{filtered.length ? 1 : 0}–{filtered.length}</strong> of {projects.length} projects</span><span><span className="sync-dot" /> Scores recalculate automatically</span></div>
              </div>

              {selected && <ProjectDetail project={selected} recommendation={recommendation} recommendationSource={recommendationSource} recommendationNote={recommendationNote} recommendationError={recommendationError} generating={generating} onRecommend={() => generateRecommendations(selected)} onEdit={() => openEdit(selected)} onDelete={() => deleteProject(selected)} />}
            </>}
          </>}
          <footer className="page-footer"><span>FLOWVERIFY <span>·</span> ENGINEERING INTELLIGENCE</span><span>ASQVF <span>v1.0</span> <span>·</span> Scores use self-reported project metrics</span></footer>
        </div>
      </section>
      {dialog && <ProjectDialog key={`${dialog}-${editing?.id ?? 'new'}`} project={editing} onClose={() => setDialog(null)} onSave={saveProject} />}
      {profileDialogOpen && <ProfileDialog user={user} onClose={() => setProfileDialogOpen(false)} onUserUpdated={onUserUpdated} />}
      {toast && <div className="toast" role="status"><Check /> {toast}</div>}
    </main>
  )
}

function SummaryCard({ label, value, icon: Icon, color, detail, trend }: { label: string; value: number; icon: typeof Code2; color: string; detail: string; trend: string }) {
  return <div className="summary-card"><div className="summary-top"><span className={`summary-icon ${color}`}><Icon /></span><span className="summary-label">{label}</span><span className="card-menu-dot">···</span></div><div className="summary-value">{value}<span className="summary-suffix">/ 100</span></div><div className="summary-detail">{detail}</div><div className="summary-rail"><span className={color} style={{ width: `${value}%` }} /></div></div>
}

function ProjectRow({ project, index, selected, onSelect }: { project: Project; index: number; selected: boolean; onSelect: () => void }) {
  const assessment = assessProject(project.metrics, project.methodology, project.phase)
  const icon = [FileCode2, Activity, Layers3, Command][index % 4]
  const Icon = icon
  return <tr className={selected ? 'selected-row' : ''} onClick={onSelect} tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect() } }}>
    <td><div className="project-cell"><span className={`project-mark mark-${index % 4}`}><Icon /></span><span><strong>{project.name}</strong><small>{project.repository || `${project.owner || 'Team project'} · Updated ${new Date(project.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`}</small></span></div></td>
    <td><span className={`method-pill method-${project.methodology.toLowerCase().replace('-', '')}`}><span />{project.methodology}</span></td><td><span className="phase-text">{project.phase}</span></td>
    <td><div className="score-cell"><ScoreRing value={assessment.quality} label="Software quality" /><span>{assessment.quality}<small>/100</small></span></div></td>
    <td><div className="readiness-cell"><div className="mini-progress"><span style={{ width: `${assessment.readiness}%` }} /></div><strong>{assessment.readiness}%</strong></div></td>
    <td><span className={`status-pill status-${project.status.toLowerCase().replace(' ', '-')}`}><span />{project.status}</span></td><td><ArrowRight className="row-arrow" /></td>
  </tr>
}

function ProjectDetail({ project, recommendation, recommendationSource, recommendationNote, recommendationError, generating, onRecommend, onEdit, onDelete }: { project: Project; recommendation: string; recommendationSource: 'local-llm' | 'rules' | ''; recommendationNote: string; recommendationError: string; generating: boolean; onRecommend: () => void; onEdit: () => void; onDelete: () => void }) {
  const assessment = assessProject(project.metrics, project.methodology, project.phase)
  return <section className="detail-layout" aria-labelledby="detail-heading"><div className="detail-main"><div className="detail-header"><div><span className="eyebrow">SELECTED PROJECT · {project.methodology.toUpperCase()}</span><h2 id="detail-heading">{project.name}</h2><p><GitBranch /> {project.repository || 'Repository not connected'} <span>·</span> {project.phase} phase</p></div><div className="detail-actions"><button className="button button-quiet" onClick={onEdit}>Edit signals</button><button className="icon-button danger-icon" onClick={onDelete} aria-label={`Delete ${project.name}`}><Trash2 /></button></div></div>
      <div className="dimension-grid">{dimensions.map((key) => { const score = project.metrics[key]; return <div className="dimension-card" key={key}><div className="dimension-top"><span>{DIMENSION_LABELS[key]}</span><strong>{score}<small>/100</small></strong></div><div className="dimension-track"><span className={score < 60 ? 'low' : score >= 80 ? 'high' : ''} style={{ width: `${score}%` }} /></div></div> })}</div>
      <div className="gate-section"><div className="gate-heading"><div><span className="eyebrow">CURRENT PHASE GATES</span><h3>{project.phase} readiness checks</h3></div><span className={`gate-total ${assessment.compliance === 100 ? 'gate-pass' : 'gate-warning'}`}>{assessment.gates.filter((gate) => gate.passed).length}/{assessment.gates.length} passed</span></div><div className="gate-list">{assessment.gates.map((gate) => <div className="gate-item" key={gate.dimension}><span className={`gate-check ${gate.passed ? 'passed' : ''}`}>{gate.passed ? <Check /> : <X />}</span><span>{gate.label}<small>Required {gate.threshold} · Current {gate.score}</small></span><span className={`gate-result ${gate.passed ? 'text-pass' : 'text-fail'}`}>{gate.passed ? 'Passed' : 'Needs work'}</span></div>)}</div></div>
    </div><aside className="readiness-panel"><div className="readiness-panel-top"><span className="eyebrow">PROJECT READINESS</span><button className="icon-button subtle-icon" aria-label="Readiness score combines quality, compliance, and progress"><CircleHelp /></button></div><ScoreRing value={assessment.readiness} label="Project readiness" size="large" /><div className={`readiness-state ${assessment.readiness >= 80 ? 'ready' : assessment.readiness < 60 ? 'risk' : ''}`}>{assessment.readiness >= 80 ? <Check /> : assessment.readiness < 60 ? <TriangleAlert /> : <Activity />}{assessment.readiness >= 80 ? 'Ready to advance' : assessment.readiness < 60 ? 'Action required' : 'Progressing'}</div><p className="readiness-copy">Composite of software quality, phase compliance, and development progress.</p><div className="score-breakdown"><div><span>Software quality</span><strong>{assessment.quality}</strong></div><div><span>SDLC compliance</span><strong>{assessment.compliance}</strong></div><div><span>Development progress</span><strong>{project.metrics.developmentProgress}</strong></div></div></aside>
      <div className="recommendation-card"><div className="recommendation-icon"><Sparkles /></div><div className="recommendation-content"><div className="recommendation-title"><div><span className="eyebrow">FLOWVERIFY ASSIST</span><h3>Engineering recommendations</h3></div><button className="button button-outline" onClick={onRecommend} disabled={generating}>{generating ? <LoaderCircle className="spin" /> : <Sparkles />}{generating ? 'Analyzing…' : recommendation ? 'Refresh insights' : 'Generate insights'}</button></div>{recommendationError ? <p className="recommendation-error" role="alert">{recommendationError}</p> : recommendation ? <><span className={`recommendation-source ${recommendationSource === 'rules' ? 'source-rules' : ''}`}>{recommendationSource === 'local-llm' ? 'Local Qwen model' : recommendationSource === 'rules' ? 'Score-based guidance' : 'AI-assisted guidance'}</span>{recommendationNote && <p className="recommendation-note">{recommendationNote}</p>}<div className="recommendation-result">{recommendation}</div></> : <p className="recommendation-placeholder">Generate prioritized next steps from this project’s scores and SDLC gate results. Recommendations are based on the metrics you’ve entered.</p>}</div></div>
  </section>
}

function MethodologyAdvisor() {
  const [requirements, setRequirements] = useState<'evolving' | 'stable'>('evolving')
  const [assurance, setAssurance] = useState<'standard' | 'high'>('standard')
  const [cadence, setCadence] = useState<'continuous' | 'milestone'>('continuous')
  const recommendation = assurance === 'high' ? 'V-Model' : requirements === 'stable' && cadence === 'milestone' ? 'Waterfall' : 'Agile'
  const descriptions = {
    Agile: 'A strong fit for evolving requirements, frequent releases, and teams that learn through short feedback loops.',
    Waterfall: 'A strong fit for stable scope, formal handoffs, and milestone-based delivery with clear approval points.',
    'V-Model': 'A strong fit when risk is high and every requirement needs traceable verification and validation evidence.',
  }

  return <section className="methodology-advisor" aria-labelledby="advisor-heading"><div className="advisor-intro"><span className="advisor-icon"><Sparkles /></span><div><span className="eyebrow">SDLC GUIDANCE ASSISTANT</span><h2 id="advisor-heading">Find a practical starting point</h2><p>Answer three questions for a transparent methodology suggestion. Your team makes the final choice.</p></div></div><div className="advisor-controls"><label htmlFor="requirements-style">How likely are requirements to change?<select id="requirements-style" value={requirements} onChange={(event) => setRequirements(event.target.value as 'evolving' | 'stable')}><option value="evolving">They will evolve as we learn</option><option value="stable">They are defined and stable</option></select></label><label htmlFor="assurance-level">How much assurance or traceability is needed?<select id="assurance-level" value={assurance} onChange={(event) => setAssurance(event.target.value as 'standard' | 'high')}><option value="standard">Standard product quality</option><option value="high">High-risk or regulated work</option></select></label><label htmlFor="release-cadence">How will the team deliver?<select id="release-cadence" value={cadence} onChange={(event) => setCadence(event.target.value as 'continuous' | 'milestone')}><option value="continuous">Frequent incremental releases</option><option value="milestone">Sequential milestones</option></select></label></div><div className="advisor-result" aria-live="polite"><div><span className="eyebrow">SUGGESTED STARTING POINT</span><h3>{recommendation}</h3><p>{descriptions[recommendation]}</p></div><span className="advisor-result-mark"><ArrowRight /></span></div></section>
}

function GuidanceView({ onCreate }: { onCreate: () => void }) {
  return <><div className="page-heading"><div><div className="eyebrow"><span className="live-pulse" /> ADAPTIVE SDLC QUALITY VALIDATION FRAMEWORK</div><h1>SDLC guidance<span className="heading-period">.</span></h1><p>Choose a delivery method. FlowVerify adapts the quality lens to match.</p></div><button className="button button-primary mobile-add" onClick={onCreate}><Plus /> New project</button></div><div className="guidance-intro"><div className="guidance-symbol"><Layers3 /></div><div><span className="eyebrow">THE ASQVF FRAMEWORK</span><h2>One framework. Three development models.</h2><p>The Adaptive SDLC Quality Validation Framework changes metric weightings and phase gates to reflect how each methodology manages risk and delivery.</p></div></div><MethodologyAdvisor /><div className="methodology-grid">{methodologyNotes.map((method) => <article className="methodology-card" key={method.name}><div className="method-card-top"><span className={`method-index index-${method.code}`}>{method.code}</span><span className="method-tag">SUPPORTED</span></div><h3>{method.name}</h3><p>{method.description}</p><div className="method-tags">{method.tags.split(' · ').map((tag) => <span key={tag}>{tag}</span>)}</div><div className="method-rule" /><div className="method-foot"><span>Adaptive quality weighting</span><Check /></div></article>)}</div><div className="method-compare"><div className="section-heading"><div><span className="eyebrow">EVALUATION MODEL</span><h2>Three independent signals</h2></div></div><div className="compare-grid"><div><span className="compare-icon mint"><Code2 /></span><strong>Software quality</strong><p>Weighted score across all six engineering quality dimensions.</p></div><div><span className="compare-icon violet"><ClipboardCheck /></span><strong>SDLC compliance</strong><p>Share of current phase gates satisfied for the chosen methodology.</p></div><div><span className="compare-icon blue"><Target /></span><strong>Project readiness</strong><p>Composite score: 45% quality, 30% compliance, and 25% progress.</p></div></div></div></>}

function EmptyWorkspace({ onCreate }: { onCreate: () => void }) {
  return <div className="empty-workspace"><div className="empty-graphic"><div className="empty-spark spark-a" /><div className="empty-spark spark-b" /><div className="empty-core"><BrandMark /></div><div className="empty-orbit orbit-a" /><div className="empty-orbit orbit-b" /></div><span className="eyebrow">YOUR ENGINEERING WORKSPACE</span><h2>Make project health visible.</h2><p>Bring quality, SDLC compliance, and delivery readiness into one clear view. Start with a project and its six engineering signals.</p><button className="button button-primary" onClick={onCreate}><Plus /> Add your first project</button><div className="empty-features"><span><Check /> 3 SDLC methodologies</span><span><Check /> 6 quality dimensions</span><span><Check /> Adaptive phase gates</span></div></div>
}
