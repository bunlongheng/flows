import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { PANEL, PANEL_CAPTION, PANEL_CLOSE } from '../panel.js'
import { isPlaying, setPlaying, subscribePlaying, isFlowing, subscribeFlowing } from '../flowClock'
import { ReactFlow, Background } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import ImportFormatsModal from '../components/ImportFormatsModal'
import { nodeTypes } from '../components/AwsNode'
import { NoteEditContext, NodeResizeContext, IconResizeContext, ShowNotesContext, ShowArrowsContext, ShowBadgeXContext, TagsAboveContext, FontsContext } from '../components/noteEditContext'
import { fontsOf, levelsOf, atLevel, levelScale, LEVEL_NAMES, levelIconK } from '../view-state.js'
import { layoutFit } from '../layout'
import { packLevel, cleanLanes, laneAxis, LANE_MIN, LANE_TITLE } from '../lanes.js'
import { Legend } from '../components/Legend'
import { legendRows, legendList } from '../legend.js'
import { edgeTypes } from '../components/GradientEdge'
import { Toast } from '../components/Toast'
import { SnapGuides } from '../components/SnapGuides'
import { Footer } from '../components/Footer'
import { flowMark } from '../brands'
import { cleanHashtags } from '../hashtags.js'
import { HashPill } from '../components/HashPill.jsx'
import { BandPanel } from '../components/BandPanel.jsx'
import { CardPanel, StepPanel } from '../components/CardPanel.jsx'
import { CurrentPanel } from '../components/CurrentPanel.jsx'
import { CodeBlock } from '../components/CodeBlock.jsx'
import { UnlockReveal } from '../components/UnlockReveal'
import { PanelResizer } from '../components/PanelResizer.jsx'

// Beta features show only with ?beta=1 in the URL.
const BETA = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('beta') === '1'


// History row time: fresh saves read as "4 min ago"; once the wall clock has
// rolled past midnight the day is worth naming again, so "yesterday 14:02".
function versionTime(iso) {
  const d = new Date(iso)
  const now = new Date()
  const minutes = Math.floor((now.getTime() - d.getTime()) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hhmm = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })
  if (d.toDateString() === now.toDateString()) return `${Math.floor(minutes / 60)} hr ago`
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) return `yesterday ${hhmm}`
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${hhmm}`
}

// One tile in the floating action pill, lit while whatever it opens is open.
// The owner's bar writes these by hand; the visitor's bar is built from this so
// a reading control looks and behaves the same for whoever is looking at it.
function BarButton({ on, label, title, onClick, children }) {
  return (
    <button className={on ? 'is-on' : ''} onClick={onClick} title={title} style={{
      display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0,
      padding: '0 10px', height: 30, borderRadius: 8, border: 'none',
      background: on ? '#f1f5f9' : 'transparent', color: on ? '#1e293b' : '#64748b',
      cursor: 'pointer', fontSize: 13, fontWeight: on ? 600 : 400,
      transition: 'all 0.1s', fontFamily: 'inherit',
    }}
      onMouseEnter={e => { if (!on) e.currentTarget.style.background = '#f1f5f9' }}
      onMouseLeave={e => { if (!on) e.currentTarget.style.background = 'transparent' }}
    >
      <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">{children}</svg>
      <span className="sd-btn-label">{label}</span>
    </button>
  )
}

// C4 level picker: C1..C4, only the levels the diagram defines (owner 2026-10-14).
function LevelPicker({ levels, active, onPick }) {
  if (levels.length < 2) return null
  return (
    <div role="radiogroup" aria-label="Architecture level" style={{ display: 'inline-flex', padding: 3, gap: 2, borderRadius: 9, background: '#eef0f3', flexShrink: 0, height: 30, boxSizing: 'border-box' }}>
      {levels.map(l => {
        const on = l === active
        return (
          <button key={l} className="sd-keep-bg" role="radio" aria-checked={on} title={`C${l} ${LEVEL_NAMES[l]}`} onClick={() => onPick(l)} style={{
            height: 24, padding: '0 10px', borderRadius: 7, border: 'none', fontSize: 12.5, fontWeight: on ? 700 : 500,
            cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.1s',
            background: on ? '#0f172a' : 'transparent', color: on ? '#fff' : '#64748b',
            boxShadow: on ? '0 1px 3px rgba(15,23,42,0.35)' : 'none',
          }}>C{l}</button>
        )
      })}
    </div>
  )
}

// The C1..C4 picker floats on its own, apart from every menu (owner 2026-10-14).
function LevelPill(props) {
  if (props.levels.length < 2) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0, background: '#ffffff', border: '1px solid #e4e6e8', borderRadius: 14, boxShadow: '0 4px 24px rgba(0,0,0,0.08)', padding: '4px 6px', marginRight: 8 }}>
      <LevelPicker {...props} />
    </div>
  )
}

const ICON = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
const EyeIcon = () => <svg {...ICON}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
const EyeOffIcon = () => <svg {...ICON}><path d="M9.9 4.2A9.6 9.6 0 0 1 12 4c6.4 0 10 8 10 8a17 17 0 0 1-2.2 3.2M6.6 6.6A17 17 0 0 0 2 12s3.6 8 10 8a9.4 9.4 0 0 0 5.4-1.6M2 2l20 20M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>

// 1 row of the Lock menu: an icon tile, a name with its state, the switch on
// the right. Every lock, the passcode included, is 1 of these.
function SwitchRow({ on, name, sub, icon, onClick }) {
  return (
    <button type="button" role="menuitemcheckbox" aria-checked={on} onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', padding: '7px 0', border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit' }}>
      <span style={{ width: 36, height: 36, borderRadius: 10, flexShrink: 0, background: '#f1f5f9', color: '#0f172a', display: 'grid', placeItems: 'center' }}>{icon}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 600, color: '#0f172a' }}>{name}</div>
        <div style={{ fontSize: 12, color: '#64748b', marginTop: 1 }}>{sub}</div>
      </span>
      <span aria-hidden="true" style={{ width: 38, height: 22, borderRadius: 11, flexShrink: 0, background: on ? '#2563eb' : '#cbd5e1', position: 'relative', transition: 'background 0.15s' }}>
        <span style={{ position: 'absolute', top: 2, left: on ? 18 : 2, width: 18, height: 18, borderRadius: 9, background: '#fff', boxShadow: '0 1px 2px rgba(15,23,42,0.25)', transition: 'left 0.15s' }} />
      </span>
    </button>
  )
}

// The passcode box: masked, with an eye to show it (only the owner ever sees
// this, so the stored passcode is in it to read or edit). Enter or Update
// saves; switching Lock access off is what removes it.
function PasscodeField({ on, current = '', onSave }) {
  const [value, setValue] = useState(current)
  const [busy, setBusy] = useState(false)
  const [shown, setShown] = useState(true)
  // A save, or another flow opened, brings a new current passcode.
  useEffect(() => { setValue(current) }, [current])
  const ready = Boolean(value.trim()) && value.trim() !== current
  const save = async () => {
    if (busy || !ready) return
    setBusy(true)
    await onSave(value.trim())
    setBusy(false)
  }
  return (
    <div onClick={e => e.stopPropagation()}>
      <div style={{ fontSize: 12.5, fontWeight: 600, color: '#64748b', letterSpacing: '0.02em' }}>Passcode</div>
      <form onSubmit={e => { e.preventDefault(); save() }} style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <span style={{ flex: 1, minWidth: 0, position: 'relative', display: 'flex' }}>
          <input value={value} onChange={e => setValue(e.target.value.toLowerCase())} onKeyDown={e => e.stopPropagation()} autoFocus={!on}
            type="text" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
            data-lpignore="true" data-1p-ignore="" data-bwignore="" data-form-type="other"
            placeholder={on ? 'Enter new passcode' : 'Choose a passcode'} aria-label="Passcode" maxLength={200}
            style={{ flex: 1, minWidth: 0, height: 38, padding: '0 38px 0 12px', fontSize: 13.5, fontWeight: 600, borderRadius: 10, border: '1px solid #e2e8f0', background: '#f8fafc', color: '#dc2626', fontFamily: 'inherit', WebkitTextSecurity: shown ? 'none' : 'disc', outline: 'none' }} />
          <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide passcode' : 'Show passcode'} title={shown ? 'Hide' : 'Show'}
            style={{ position: 'absolute', right: 4, top: 4, width: 30, height: 30, display: 'grid', placeItems: 'center', border: 'none', background: 'none', color: '#64748b', cursor: 'pointer', outline: 'none' }}>
            {shown ? <EyeIcon /> : <EyeOffIcon />}
          </button>
        </span>
        <button type="submit" disabled={busy || !ready}
          style={{ height: 38, padding: '0 16px', borderRadius: 10, border: 'none', background: '#2563eb', color: '#fff', fontSize: 13, fontWeight: 600, cursor: ready ? 'pointer' : 'default', opacity: ready ? 1 : 0.45, fontFamily: 'inherit' }}>
          {on ? 'Update' : 'Set'}
        </button>
      </form>
    </div>
  )
}

// ─── Detail (canvas) view ───────────────────────────────────────────────────

export function DetailView({
  toast,
  onBack,
  rfInstance: rfInstanceRef, flashZoomHud, zoomHudRef,
  showSharePanel, setShowSharePanel,
  // Owner only: undefined for anyone else, same as onSetLocks below - one
  // gate, not two.
  showHistoryPanel, setShowHistoryPanel, onRestored,
  showSteps, setShowSteps,
  showNotes, setShowNotes,
  showArrows = true, setShowArrows, showBadgeX = true, tagsAbove = false,
  showLegend = true, setShowLegend,
  level = null, setLevel,
  // A card's drill-in view: { nodeId, title } while it is up, a click to open
  // one from the card panel, and the way back to the main diagram.
  drill, onDrill, onDrillBack,
  badgeMode, setBadgeMode,
  activeDiagram,
  nodes, edges, onNodesChange, onEdgesChange, onNodeDragStop, snapGuides = [], onPaneTap,
  exportPng, exportWebp, exportGif, exportCode, exportJson, copyLink, copiedLink, shareAction, copiedShare, copyCode, copiedCode,
  shareSlug, shareUrl,
  showDocs, setShowDocs, copiedLabel, onCopyFormat,
  bandPick, onBandColor,
  onRename,
  onHashtags,
  isPublic,
  saveState = 'idle',
  onArrange,
  canUndo, canRedo, onUndo, onRedo,
  onDeleteDiagram,
  // Two locks, both on for every flow until the owner lifts one. The delete
  // lock keeps Delete inert; the edit lock keeps agents from rewriting it.
  // onSetLocks({ locked } | { edit_locked }) flips one.
  isLocked, isEditLocked, onSetLocks,
  // (nodeId, note) => void when the owner is signed in; undefined otherwise,
  // which makes every node note read-only (shared links, /demo).
  onNoteChange,
  // (nodeId, { w, h }) => void when the owner is signed in; undefined
  // otherwise, which makes every node card a fixed, non-resizable size.
  onNodeResize,
  onConnect,
  // (nodeId, iconSize | null) => void when the owner is signed in; undefined
  // otherwise. Resizes the icon/photo INSIDE the card, independent of the card.
  onIconResize,
  // Owner only: is the open diagram public, and a click to flip it. Undefined
  // for anyone else, which hides the pill.
  isDiagramPublic, onToggleVisibility, hasPasscode, passcode, onSetPasscode,
  // A visitor on /demo or a shared link sees the diagram exactly as the owner
  // left it: nodes are locked, and the tools that change or take a copy of it
  // (Arrange, Undo/Redo, Code, Share, every export) are not rendered. They keep
  // Fit, Steps and the badge style - reading aids that cannot break
  // the layout. Too much freedom on a showcase only makes it look broken.
  canEdit = true,
  // Owner only: publish the moment the Share panel opens, so the pill flips and
  // the preview shows the real card right then - not after Copy link.
  onShareOpen,
  // The current's speed and amount, and a click to change one. onCurrentChange
  // is undefined for anyone but the owner, which is what hides the panel: a
  // visitor reads the diagram the way the owner left it running.
  current, onCurrentChange,
  // Match / Auto / Custom card sizes, picked in the same panel. Only Custom
  // shows the resize handles: the other 2 decide the size themselves.
  sizing, onSizingChange,
  onFontsChange, layout, onLayoutChange,
}) {
  const brand = flowMark({ icon: activeDiagram?.icon, title: activeDiagram?.title, nodes: activeDiagram?.data?.nodes })
  const [confirmDelete, setConfirmDelete] = useState(false)
  // The Arrange button opens a small style menu instead of arranging directly.
  // Open menu holds the screen spot under the button. It is fixed, not absolute:
  // the header scrolls sideways, so anything absolute inside it is clipped at
  // the header's bottom edge and the canvas takes the click instead.
  const [arrangeMenu, setArrangeMenu] = useState(null)
  const arrangeRef = useRef(null)
  useEffect(() => {
    if (!arrangeMenu) return
    const onPointerDown = e => { if (arrangeRef.current && !arrangeRef.current.contains(e.target)) setArrangeMenu(null) }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [arrangeMenu])
  // The Lock button opens the same kind of menu, one row per lock.
  const [lockMenu, setLockMenu] = useState(null)
  // Lock access switched on but no passcode typed yet: the box is open.
  const [passOpen, setPassOpen] = useState(false)
  // Switching Lock access off and on again in the same visit puts the same
  // passcode back; another flow or a reload starts clean.
  const lastPass = useRef('')
  useEffect(() => { lastPass.current = '' }, [activeDiagram?.id])
  const toggleAccess = () => {
    if (hasPasscode) { lastPass.current = passcode || ''; onSetPasscode(''); setPassOpen(false); return }
    if (lastPass.current) { onSetPasscode(lastPass.current); return }
    setPassOpen(!passOpen)
  }
  const savePasscode = async v => { const ok = await onSetPasscode(v); if (ok) { setPassOpen(false); if (v) setLockMenu(null) } return ok }
  const lockRef = useRef(null)
  useEffect(() => {
    if (!lockMenu) return
    const onPointerDown = e => { if (lockRef.current && !lockRef.current.contains(e.target)) setLockMenu(null) }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [lockMenu])
  // The goal paragraph opens at the top left on a tablet or desktop (owner
  // 2026-10-19: "show goal on top left like before"); a phone starts folded to
  // the badge so it keeps the whole canvas. A click folds it either way.
  const [infoOpen, setInfoOpen] = useState(() => typeof window === 'undefined' || !window.matchMedia?.('(max-width: 640px)')?.matches)
  // The card panel: a clicked card's id, read back into the live node so a
  // deleted card closes the panel on its own rather than holding a stale copy.
  const [cardId, setCardId] = useState(null)
  const card = cardId ? nodes.find(n => n.id === cardId) : null
  useEffect(() => { setCardId(null) }, [activeDiagram?.id])
  // The step panel: a tapped tag's line, read back live like the card panel.
  const [stepId, setStepId] = useState(null)
  const step = stepId ? edges.find(e => e.id === stepId) : null
  useEffect(() => { setStepId(null) }, [activeDiagram?.id])
  // The current panel, opened by clicking the Start here pill (owner
  // 2026-10-09). Same slot as the card panel, so opening either closes the other.
  const [currentOpen, setCurrentOpen] = useState(false)
  useEffect(() => { setCurrentOpen(false) }, [activeDiagram?.id])
  // Never 2 panels at once (owner rule 2026-10-09): opening one closes whichever
  // was open, so the latest opened is the only one on screen.
  const openPanels = { share: showSharePanel, history: showHistoryPanel, card: !!cardId, step: !!stepId, current: currentOpen, band: bandPick?.key || null }
  const prevPanels = useRef(openPanels)
  useEffect(() => {
    const prev = prevPanels.current
    prevPanels.current = openPanels
    const fresh = Object.keys(openPanels).filter(k => openPanels[k] && !prev[k])
    if (!fresh.length) return
    const keep = fresh[fresh.length - 1]
    if (keep !== 'share' && showSharePanel) setShowSharePanel(false)
    if (keep !== 'history' && showHistoryPanel) setShowHistoryPanel(false)
    if (keep !== 'card' && cardId) setCardId(null)
    if (keep !== 'step' && stepId) setStepId(null)
    if (keep !== 'current' && currentOpen) setCurrentOpen(false)
    if (keep !== 'band' && bandPick) onPaneTap?.()
    // Reacts to a panel opening, nothing else; the setters are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSharePanel, showHistoryPanel, cardId, stepId, currentOpen, bandPick?.key])
  useEffect(() => {
    if (!cardId && !stepId && !currentOpen) return
    const onKeyDown = e => { if (e.key === 'Escape') { setCardId(null); setStepId(null); setCurrentOpen(false) } }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [cardId, stepId, currentOpen])
  // Esc leaves a drill-in view once no panel is left to close.
  useEffect(() => {
    if (!drill || !onDrillBack || cardId || stepId || currentOpen) return
    const onKeyDown = e => { if (e.key === 'Escape') onDrillBack() }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [drill, onDrillBack, cardId, stepId, currentOpen])
  // A tapped tag (GradientEdge) opens its step, never the line under it.
  useEffect(() => {
    const onStep = e => { setCurrentOpen(false); setStepId(e.detail) }
    document.addEventListener('sd-step-open', onStep)
    return () => document.removeEventListener('sd-step-open', onStep)
  }, [])
  // A phone is about 1/7 as wide as a big diagram, so the desktop zoom floor of
  // 0.2 stopped the pinch while the board was still wider than the glass. A
  // narrow screen gets to go all the way out instead.
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    // No matchMedia means no window to measure - a test renderer, or a server.
    // Wide is the right answer there: it is the full canvas, nothing withheld.
    const m = window.matchMedia?.('(max-width: 880px)')
    if (!m) return
    const on = () => setNarrow(m.matches)
    on()
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  // A finger has no hover and no precision, so every touch screen - iPad as
  // well as iPhone - opens READ ONLY: the canvas is a PDF, pinch and pan and
  // nothing else. Width alone was the wrong test; an iPad is wider than the
  // phone breakpoint and still gets fingers.
  const [touch, setTouch] = useState(false)
  useEffect(() => {
    const m = window.matchMedia?.('(pointer: coarse)')
    if (!m) return
    const on = () => setTouch(m.matches)
    on()
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  // The pencil is the way in: tap it and the tools appear and the cards move.
  // It starts off on every touch screen, so looking at a diagram can never
  // drag a card by accident.
  const [touchEdit, setTouchEdit] = useState(false)
  // The edit lock freezes the canvas for EVERYONE, the owner included. It used
  // to hold only agents back while the owner's own drags still landed, which
  // read as the lock simply not working.
  // A phone only reads: pinch to zoom and pan, no pencil, nothing to adjust.
  // Editing is for a desktop or an iPad (short side 600 px or more).
  const phone = touch && typeof window !== 'undefined' && Math.min(window.screen?.width || 0, window.screen?.height || 0) > 0 && Math.min(window.screen.width, window.screen.height) < 600
  const frozen = !!isEditLocked || phone || ((touch || narrow) && !touchEdit)
  const viewOnly = frozen
  // Selecting is reading, not editing: on a desktop a locked diagram still
  // lights a card's lines when you click it. A finger is the exception - it is
  // wider than a card, so a tap meant to zoom must land on nothing.
  const fingerOnly = (touch || narrow) && !touchEdit
  // The 2 things the top-left "i" is about: the summary text a diagram may
  // carry, and whether this reader is the owner, who can set the current.
  const summary = activeDiagram?.pattern || activeDiagram?.description
  const currentControl = !!onCurrentChange && !narrow

  // The tools that change the layout follow the same rule as the canvas: no
  // Arrange, no Undo, no Code while the diagram is frozen.
  const canEditNow = canEdit && !frozen
  const levels = useMemo(() => levelsOf(nodes), [nodes])
  const active = levels.includes(level) ? level : (levels[0] ?? null)
  const shown = levels.length >= 2 ? active : null
  const atShown = useMemo(() => atLevel(nodes, edges, shown), [nodes, edges, shown])
  // A level below the top is auto-laid out and scaled up; swimlanes only filter.
  const hasLanes = (activeDiagram?.view_state?.lanes || []).length > 0 || nodes.some(n => n.type === 'lane' || n.type === 'laneGrips' || n.type === 'laneEnd')
  const scale = hasLanes ? 1 : levelScale(levels, shown)
  // A lane diagram below its top level packs its cards instead (packLevel, shared with the export).
  const packed = hasLanes && shown != null && shown < levels[levels.length - 1]
  const levelView = shown != null && (scale !== 1 || packed)
  const iconK = levelIconK(levels, shown)
  // A card's scaled `data` is cached by its source data and the scale, so a
  // card whose data did not change keeps the SAME object: AwsNode is memoised
  // on it, and its note effect re-publishes on every render, which re-renders
  // App - a new object every time would loop. The layout reads the stored
  // size, never the measured (already scaled) one, so positions scale once.
  // layoutFit picks dagre or the fan, whichever fits the window bigger.
  const scaledData = useRef(new Map())
  const viewNodes = useMemo(() => {
    const cache = scaledData.current
    if (packed) {
      const laneCfg = cleanLanes(activeDiagram?.view_state?.lanes || [])
      const axis = laneAxis(laneCfg)
      const box = n => ({ id: n.id, x: n.position.x, y: n.position.y, w: n.data?.size?.w ?? 180, h: n.data?.size?.h ?? 180 })
      const cards = atShown.nodes.filter(n => n.type === 'awsNode')
      const { pos, lanes } = packLevel(laneCfg, nodes.filter(n => n.type === 'awsNode').map(box), new Set(cards.map(n => n.id)))
      if (!pos.size) return atShown.nodes
      const [at, size, cross, csize] = axis === 'col' ? ['x', 'width', 'y', 'height'] : ['y', 'height', 'x', 'width']
      const tall = n => (cross === 'y' ? n.measured?.height ?? n.data?.size?.h : n.measured?.width ?? n.data?.size?.w) ?? 180
      const far = (list, p) => Math.max(...list.map(n => p(n)[cross] + tall(n)))
      const shrink = far(nodes.filter(n => n.type === 'awsNode'), n => n.position) - far(cards, n => pos.get(n.id))
      const byId = new Map(lanes.map(l => [l.id, l])), titleK = levelScale(levels, shown)
      return atShown.nodes.flatMap(n => {
        if (n.type === 'awsNode') return [{ ...n, position: pos.get(n.id) || n.position }]
        if (n.type !== 'lane') return n.type === 'laneGrips' || n.type === 'laneEnd' ? [] : [n]
        const l = byId.get(n.data?.laneId)
        if (!l) return []
        const lw = axis === 'col' ? l.w : l.h, lc = Math.max(LANE_MIN, (n[csize] ?? 0) - shrink)
        // The band titles grow with the level, as a level view's text does.
        return [{ ...n, position: { ...n.position, [at]: l[axis === 'col' ? 'x' : 'y'] }, [size]: lw, [csize]: lc, measured: { ...n.measured, [size]: lw, [csize]: lc }, data: { ...n.data, size: (n.data?.size || LANE_TITLE) * titleK } }]
      })
    }
    if (!levelView) {
      if (iconK === 1) return atShown.nodes
      // The stored layout at a lower level: same cards, smaller icon, the data object cached like below.
      return atShown.nodes.map(n => {
        if (n.type !== 'awsNode') return n
        const hit = cache.get(n.id)
        let data = hit && hit.src === n.data && hit.scale === 1 ? hit.data : null
        if (!data) { data = { ...n.data, iconK }; cache.set(n.id, { src: n.data, scale: 1, data }) }
        return { ...n, data }
      })
    }
    const kept = atShown.nodes.filter(n => n.type !== 'marker')
    const cards = kept.filter(n => n.type === 'awsNode')
    // No window size: the export and check:overlaps lay out the same level view, so all 3 must agree.
    const laid = new Map(layoutFit(cards.map(n => ({ ...n, measured: undefined })), atShown.edges).map(n => [n.id, n.position]))
    const k = (v) => v ? { w: v.w * scale, h: v.h * scale } : v
    return [...cards.map(n => {
      const d = n.data || {}
      const hit = cache.get(n.id)
      let data = hit && hit.src === n.data && hit.scale === scale ? hit.data : null
      if (!data) {
        const size = d.size || (typeof d.image === 'string' && d.image.startsWith('data:image/') ? { w: 240, h: 225 } : { w: 180, h: 180 })
        data = { ...d, size: k(size), ...(iconK !== 1 ? { iconK } : {}), ...(d.iconSize ? { iconSize: k(d.iconSize) } : {}) }
        cache.set(n.id, { src: n.data, scale, data })
      }
      const p = laid.get(n.id)
      return { ...n, position: { x: p.x * scale, y: p.y * scale }, ...(n.width ? { width: n.width * scale, height: n.height * scale } : {}), data }
    }), ...kept.filter(n => n.type !== 'awsNode')]
  }, [atShown, levelView, scale, iconK, packed, nodes, levels, shown, activeDiagram?.view_state?.lanes])
  const canvasEdges = useMemo(() => {
    // A level view is laid out fresh, so a tag, bend or end dragged on the stored layout does not apply.
    const edges = levelView
      ? atShown.edges.map(e => (e.data && (e.data.labelT != null || e.data.bend || e.data.ends) ? { ...e, data: { ...e.data, labelT: undefined, bend: undefined, ends: undefined } } : e))
      : atShown.edges
    return viewOnly
      ? edges.map(e => (e.data?.onLabelMove || e.data?.onEndMove || e.data?.onBendMove || e.data?.onLabelEdit
        ? { ...e, data: { ...e.data, onLabelMove: undefined, onEndMove: undefined, onBendMove: undefined, onLabelEdit: undefined } }
        : e))
      : edges
  }, [atShown, viewOnly, levelView])
  // Read only stays read only: no band grips (move, size, pick) unless this
  // reader may edit right now - never on a phone outside edit, never locked.
  const canvasNodes = useMemo(() => (canEditNow ? viewNodes : viewNodes.filter(n => n.type !== 'laneGrips')), [viewNodes, canEditNow])
  // A level change shows fewer or more cards: re-fit so they fill the canvas.
  // The zoom floor drops by the level scale: a scaled view fits where the plain one did.
  const firstLevel = useRef(true)
  useEffect(() => {
    if (firstLevel.current) { firstLevel.current = false; return }
    const t = setTimeout(() => { rfInstanceRef.current?.fitView({ padding: 0.15, duration: 300 }); setFitted(true) }, 60)
    return () => clearTimeout(t)
  }, [shown])
  // What the bottom-left legend explains: only the looks this diagram uses.
  // The diagram's text sizes (view_state.fonts) for every card and tag.
  const fonts = useMemo(() => fontsOf(activeDiagram?.view_state), [activeDiagram])
  const drawFonts = useMemo(() => scale === 1 ? fonts : { title: fonts.title * scale, sub: fonts.sub * scale, tag: fonts.tag * scale, note: 10 * scale }, [fonts, scale])
  const legend = useMemo(() => legendList(legendRows(
    viewNodes.filter(n => n.type === 'awsNode').map(n => n.data || {}),
    atShown.edges.filter(e => e.type === 'gradient').map(e => ({ style: e.data?.style, sunset: !!e.data?.sunsetLine })),
  ), activeDiagram?.view_state?.legend), [atShown, viewNodes, activeDiagram])
  // Fit is an ACTION, but it reads as a state on touch (the inline hover
  // background never clears without a mouseleave). So make the state real:
  // lit only while the canvas actually IS the fitted view, cleared the moment
  // you pan or zoom away from it.
  const [fitted, setFitted] = useState(true)
  // Mirrored from flowClock so the button reflects the real state even when
  // something else stops the dots. Still by default - a diagram is usually being
  // read, not watched.
  const [playing, setPlayingState] = useState(isPlaying)
  useEffect(() => subscribePlaying(setPlayingState), [])
  // What the canvas draws: solid still lines while paused, dashes and dots
  // while playing or while a GIF capture is stepping the dots (see flowClock).
  const [flowing, setFlowing] = useState(isFlowing)
  useEffect(() => subscribeFlowing(setFlowing), [])

  // The title outranks the button labels. When the name would have to
  // truncate to fit the labelled bar, the bar drops to icons instead; the
  // labels come back once the header is wide enough for both again. The
  // width that needs is remembered at the moment of collapse (the width it
  // had plus the part of the title that was cut off), so this settles in one
  // pass rather than flapping. A title change forgets it and measures afresh.
  const headerRef = useRef(null)
  const [iconsOnly, setIconsOnly] = useState(false)
  const labelsFitAt = useRef(0)
  const measuredTitle = useRef(null)
  const titleText = activeDiagram?.title || ''
  // The owner renames in place: click the title, Enter or a click away saves,
  // Escape drops it. null means not editing.
  const [titleDraft, setTitleDraft] = useState(null)
  const saveTitle = () => {
    const next = (titleDraft || '').replace(/\s+/g, ' ').trim()
    setTitleDraft(null)
    if (next && next !== titleText) onRename(next)
  }
  // Hashtags edit the same way: click the pills (or "+ #"), type "c4 thryv".
  const hashtags = activeDiagram?.hashtags || []
  const [tagDraft, setTagDraft] = useState(null)
  const saveTags = () => {
    const next = cleanHashtags(tagDraft || '')
    setTagDraft(null)
    if (next.join(' ') !== hashtags.join(' ')) onHashtags(next)
  }
  useLayoutEffect(() => {
    const header = headerRef.current
    if (!header || typeof ResizeObserver === 'undefined') return
    if (measuredTitle.current !== titleText) { measuredTitle.current = titleText; labelsFitAt.current = 0 }
    const check = () => {
      const title = header.querySelector('.sd-detail-title')
      if (!title) return
      const width = header.clientWidth
      const cut = title.scrollWidth - title.clientWidth
      if (!iconsOnly && cut > 0) { labelsFitAt.current = width + cut + 8; setIconsOnly(true) }
      else if (iconsOnly && width >= labelsFitAt.current) setIconsOnly(false)
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(header)
    return () => ro.disconnect()
  }, [iconsOnly, titleText])
  const fitNow = () => {
    rfInstanceRef.current?.fitView({ padding: 0.12, duration: 400 })
    setFitted(true)
  }

  // Opening or closing a side panel changes how much canvas the diagram has, so
  // whatever was fitted a moment ago no longer is. Re-fit on every toggle, in
  // both directions, after a tick so the panel's width is already applied.
  //
  // NOT on mount: onInit already fits, and firing a second animated fitView on
  // top of it left the viewport still settling - enough to shift a drag by half
  // a pixel and break the snap-align spec.
  // Rotating a phone changes the canvas shape, so the old fit is wrong the
  // moment it happens. Re-fit on resize/rotate, but only while the view IS the
  // fitted one - someone who has pinched in keeps their zoom.
  const fittedRef = useRef(true)
  useEffect(() => { fittedRef.current = fitted }, [fitted])
  useEffect(() => {
    let t
    const refit = () => {
      clearTimeout(t)
      t = setTimeout(() => {
        if (!fittedRef.current) return
        rfInstanceRef.current?.fitView({ padding: 0.15, duration: 300 })
        setFitted(true)
      }, 180)
    }
    window.addEventListener('resize', refit)
    window.addEventListener('orientationchange', refit)
    return () => { clearTimeout(t); window.removeEventListener('resize', refit); window.removeEventListener('orientationchange', refit) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The card panel counts as a side panel too (owner rule 2026-10-08: it should
  // behave like Share): it refits when it opens and when it closes, not when the
  // reader hops from 1 card to the next inside the same open panel.
  const didMountFit = useRef(false)
  const cardOpen = !!cardId
  useEffect(() => {
    if (!didMountFit.current) { didMountFit.current = true; return }
    const t = setTimeout(fitNow, 60)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSteps, showSharePanel, showHistoryPanel, cardOpen, currentOpen])

  // History panel: fetch the list on open, and again after every restore - a
  // restore is itself versioned, so the fresh top row is always what just ran.
  const [versions, setVersions] = useState([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState(null)
  const [restoringId, setRestoringId] = useState(null)
  const [restoreError, setRestoreError] = useState(null)
  function loadVersions() {
    if (!activeDiagram?.id) return
    setHistoryLoading(true)
    setHistoryError(null)
    fetch(`/api/flows/${activeDiagram.id}/versions`, { credentials: 'include' })
      .then(r => { if (!r.ok) throw new Error(); return r.json() })
      .then(data => setVersions(data.versions || []))
      .catch(() => setHistoryError('Could not load history'))
      .finally(() => setHistoryLoading(false))
  }
  useEffect(() => {
    if (!showHistoryPanel) return
    setRestoreError(null)
    loadVersions()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showHistoryPanel])

  function handleRestore(v) {
    if (restoringId || !activeDiagram?.id) return
    if (!window.confirm(`Restore the version from ${versionTime(v.saved_at)}? The current diagram is kept in history.`)) return
    setRestoringId(v.id)
    setRestoreError(null)
    fetch(`/api/flows/${activeDiagram.id}/versions/${v.id}/restore`, { method: 'POST', credentials: 'include' })
      .then(async r => {
        const body = await r.json().catch(() => ({}))
        if (r.status === 409) { setRestoreError(body.detail || body.error || 'This diagram is locked'); return }
        if (!r.ok) { setRestoreError('Could not restore that version'); return }
        onRestored?.()
        loadVersions()
      })
      .catch(() => setRestoreError('Could not restore that version'))
      .finally(() => setRestoringId(null))
  }
  return (
    // Pinned to the viewport edges, not sized in vw/dvh: in an iOS Home Screen
    // app held sideways, 100vw can come up short of the screen and the body shows
    // as a pale strip beside the status icons. inset 0 always reaches the edges.
    <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', fontFamily: 'Inter, system-ui, -apple-system, sans-serif' }}>
      <Toast message={toast.message} visible={toast.visible} />

      {/* Header - diagrams-style floating pill toolbar. Scrolls horizontally on
          narrow screens so every action stays reachable instead of clipping. */}
      {/* A visitor gets the slim bar Sequences and Mindmaps put over a shared
          diagram - the wordmark home - and the reading half of the owner's
          toolbar with it: the dots played or paused, the steps and notes on or
          off, and the pictures of the diagram under Share. Nothing here changes
          the diagram; everything that does (Arrange, Fit, Undo, History, Lock,
          Delete) is still the owner's alone. Without
          these a shared link is a picture the reader cannot turn the animation
          off on. */}
      {!canEdit ? (
      <header className="sd-share-header" style={{
        height: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
        padding: '0 20px', paddingTop: 'env(safe-area-inset-top)', boxSizing: 'content-box', flexShrink: 0,
        background: '#ffffff', borderBottom: '1px solid #e5e7eb',
        overflowX: 'auto', overflowY: 'hidden', WebkitOverflowScrolling: 'touch',
      }}>
        <a href="/demo" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', flexShrink: 0 }}>
          <img src="/icon-96.png" alt="Flows" width={28} height={28} style={{ borderRadius: 7 }} />
          <span className="sd-hide-mobile" style={{ fontSize: 15, fontWeight: 800, letterSpacing: '-0.01em', color: '#111827' }}>Flows</span>
        </a>

        {/* The diagram's own name, with the brand mark the owner's bar and the
            gallery card carry, so a visitor knows which flow this is without
            reading the URL. It takes the room between the wordmark and the pill
            and trims with an ellipsis before anything else gives. */}
        <div className="sd-share-title" style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
          <span aria-hidden="true" style={{ width: 1, height: 22, background: '#e4e6e8', flexShrink: 0, marginRight: 2 }} />
          {brand && (
            <span className="sd-brand-tile" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 36, borderRadius: 10, background: '#ffffff', border: '1px solid #e4e6e8', flexShrink: 0 }}>
              <img src={brand.icon} alt="" width={16} height={16} style={{ objectFit: 'contain' }} />
            </span>
          )}
          <span style={{ fontSize: 15, fontWeight: 700, color: '#1c1e21', letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
            {activeDiagram?.title || 'Untitled diagram'}
          </span>
          {(activeDiagram?.hashtags || []).map(h => <HashPill key={h} tag={h} />)}
        </div>

        <LevelPill levels={levels} active={active} onPick={l => setLevel && setLevel(l)} />
        <div className="sd-detail-actions" style={{
          display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0,
          background: '#ffffff', border: '1px solid #e4e6e8', borderRadius: 14,
          boxShadow: '0 4px 24px rgba(0,0,0,0.08)', padding: '4px 6px',
        }}>
          <BarButton on={playing} label={playing ? 'Pause' : 'Play'} title={playing ? 'Stop the flowing dots' : 'Play the flowing dots'} onClick={() => setPlaying(!playing)}>
            {playing ? <><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></>
                     : <path d="M7 4.5v15l12-7.5z"/>}
          </BarButton>
          <div className="sd-divider" style={{ width: 1, height: 18, background: '#e4e6e8', flexShrink: 0, margin: '0 2px' }} />
          <BarButton on={showSteps} label="Steps" title={showSteps ? 'Hide the step numbers' : 'Number every step'} onClick={() => setShowSteps(v => !v)}>
            <line x1="10" y1="6" x2="21" y2="6"/><line x1="10" y1="12" x2="21" y2="12"/><line x1="10" y1="18" x2="21" y2="18"/>
            <path d="M4 6h1v4"/><path d="M4 10h2"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/>
          </BarButton>
          <BarButton on={showNotes} label="Notes" title={showNotes ? 'Hide the note under each node' : 'Show the note under each node'} onClick={() => setShowNotes(v => !v)}>
            <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>
            <line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>
          </BarButton>
          {setShowArrows && <BarButton on={showArrows} label="Arrows" title={showArrows ? 'Hide the arrowheads' : 'Show which way each line goes'} onClick={() => setShowArrows(v => !v)}>
            <line x1="4" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/>
          </BarButton>}
          {setShowLegend && legend.length > 0 && <BarButton on={showLegend} label="Legend" title={showLegend ? 'Hide the legend' : 'Show what the colours and dashes mean'} onClick={() => setShowLegend(v => !v)}>
            <rect x="4" y="4" width="16" height="16" rx="2"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="15" x2="16" y2="15"/>
          </BarButton>}
          <div className="sd-divider" style={{ width: 1, height: 18, background: '#e4e6e8', flexShrink: 0, margin: '0 2px' }} />
          <BarButton on={showSharePanel} label="Share" title="Download a picture of this diagram, or copy the link" onClick={() => setShowSharePanel(v => !v)}>
            <path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/>
          </BarButton>
        </div>

        {/* Nothing follows the pill: it sits against the right edge, the way
            the owner's own toolbar ends. Download PNG was a second door to the
            one the Share panel already opens, and a Sign in button only asks a
            reader with no account for something they cannot give. */}
      </header>
      ) : (
      <header ref={headerRef} className={`sd-detail-header${iconsOnly ? ' sd-icons-only' : ''}`} style={{
        height: 54, background: 'linear-gradient(180deg, #fbfbfc 0%, #eef0f3 100%)', borderBottom: '1px solid #e4e7ea',
        display: 'flex', alignItems: 'center', padding: '0 16px', paddingTop: 'env(safe-area-inset-top)', boxSizing: 'content-box', gap: 10, flexShrink: 0,
        overflowX: 'auto', overflowY: 'hidden', WebkitOverflowScrolling: 'touch',
      }}>
        {/* Back button */}
        <button onClick={() => { onBack() }}
          aria-label="Back to gallery"
          style={{
            width: 36, height: 36, borderRadius: 10, flexShrink: 0,
            border: '1px solid #e4e6e8', background: '#ffffff',
            boxShadow: '0 2px 8px rgba(0,0,0,0.07)',
            color: '#64748b', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'background 0.1s',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = '#e9ecef')}
          onMouseLeave={e => (e.currentTarget.style.background = '#ffffff')}
        >
          <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 12H5M12 19l-7-7 7-7"/>
          </svg>
        </button>

        {/* Diagram name (with brand logo, matching the card) */}
        {/* Same tile as the Back button beside it - 36px, radius 10, same border -
            so the 2 marks at the start of the bar read as one pair. */}
        {brand && (
          <span className="sd-brand-tile" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 36, borderRadius: 10, background: '#ffffff', border: '1px solid #e4e6e8', flexShrink: 0 }}>
            <img src={brand.icon} alt="" width={16} height={16} style={{ objectFit: 'contain' }} />
          </span>
        )}
        {titleDraft != null ? (
          <input className="sd-detail-title" autoFocus value={titleDraft} maxLength={200} aria-label="Flow title"
            onChange={e => setTitleDraft(e.target.value)} onBlur={saveTitle} onFocus={e => e.target.select()}
            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') setTitleDraft(null) }}
            style={{ fontSize: 15, fontWeight: 700, color: '#1c1e21', letterSpacing: '-0.01em', minWidth: 0, flex: '0 1 420px', padding: '4px 8px', margin: '-5px 0', border: '1px solid #3b82f6', borderRadius: 8, outline: 'none', fontFamily: 'inherit' }} />
        ) : (
          <span className="sd-detail-title" title={onRename ? 'Click to rename' : undefined}
            onClick={onRename ? () => setTitleDraft(titleText) : undefined}
            style={{ fontSize: 15, fontWeight: 700, color: '#1c1e21', letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, cursor: onRename ? 'text' : undefined }}>
            {activeDiagram?.title || 'Untitled diagram'}
          </span>
        )}
        {tagDraft != null ? (
          <input autoFocus value={tagDraft} maxLength={200} aria-label="Hashtags" placeholder="#c4 #thryv"
            onChange={e => setTagDraft(e.target.value)} onBlur={saveTags}
            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') setTagDraft(null) }}
            style={{ fontSize: 12, fontWeight: 600, color: '#4338ca', width: 160, padding: '3px 8px', border: '1px solid #3b82f6', borderRadius: 8, outline: 'none', fontFamily: 'inherit', flexShrink: 0 }} />
        ) : (hashtags.length > 0 || onHashtags) && (
          <span className="sd-hashtags" title={onHashtags ? 'Click to edit hashtags' : undefined}
            onClick={onHashtags ? () => setTagDraft(hashtags.map(h => `#${h}`).join(' ')) : undefined}
            style={{ display: 'inline-flex', gap: 4, flexShrink: 0, cursor: onHashtags ? 'text' : undefined }}>
            {hashtags.length ? hashtags.map(h => <HashPill key={h} tag={h} />) : <HashPill tag="" />}
          </span>
        )}

        {/* Visibility pill, owner only. The owner can open every diagram, so a
            private one looks shared when it is not - the recipient gets a 404
            and Slack a generic card. This says which it is, and flips it. */}
        {/* 1 status icon, never 2: a passcode-locked link is not public, so
            with a passcode set the key below stands alone. */}
        {onToggleVisibility && !hasPasscode && (
          <button type="button" className="sd-visibility sd-keep-bg" data-public={isDiagramPublic ? '1' : '0'}
            role="switch" aria-checked={isDiagramPublic} aria-label={isDiagramPublic ? 'Public: anyone with the link can open it' : 'Private: only you can open it'}
            onClick={onToggleVisibility}
            title={isDiagramPublic
              ? 'Public: anyone with the link can open it, and it previews with the diagram. Click to make it private.'
              : 'Private: only you can open it. Anyone else gets a 404 and a generic preview card. Click to publish.'}
            style={{
              flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              width: 28, height: 28, padding: 0, borderRadius: 999, cursor: 'pointer',
              background: isDiagramPublic ? '#ecfdf5' : '#fffbeb',
              color: isDiagramPublic ? '#047857' : '#b45309',
              border: `1px solid ${isDiagramPublic ? '#a7f3d0' : '#fde68a'}`,
            }}>
            {isDiagramPublic
              ? <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
              : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>}
          </button>
        )}

        {/* Passcode on, owner only: the link opens to a lock screen until the
            visitor types it. Adding one lives in the Lock menu. */}
        {onSetPasscode && hasPasscode && (
          <button type="button" className="sd-passcode sd-hide-mobile sd-keep-bg"
            onClick={() => lockRef.current?.querySelector('button')?.click()}
            aria-label="Passcode on: change or remove it"
            title="Passcode on: the link opens to a lock screen. Click to change or remove it."
            style={{
              flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              width: 28, height: 28, padding: 0, borderRadius: 999, cursor: 'pointer',
              background: '#0f172a', color: '#fff', border: '1px solid #0f172a',
            }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/></svg>
          </button>
        )}

        {/* Layout save indicator: spinner while saving, green check when saved. */}
        {saveState === 'saving' && (
          <span className="sd-save-spin" title="Saving layout..." style={{ flexShrink: 0, width: 16, height: 16, borderRadius: '50%', border: '2px solid #cbd5e1', borderTopColor: '#1c1e21', display: 'inline-block' }} />
        )}
        {saveState === 'saved' && (
          <span className="sd-save-check" title="Layout saved" style={{ flexShrink: 0, width: 17, height: 17, borderRadius: '50%', background: '#16a34a', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
          </span>
        )}

        <div style={{ flex: 1 }} />

        {/* Action toolbar - floating pill */}
        {/* Owner only. A visitor gets the diagram the way the owner left it - the
            same panels, the same badge style, playing on its own - and nothing
            to change it with, the same plain share view Sequences and Mindmaps
            give. */}
        <LevelPill levels={levels} active={active} onPick={l => setLevel && setLevel(l)} />
        {canEdit && (
        <div className="sd-detail-actions" style={{
          display: 'flex', alignItems: 'center', gap: 2,
          background: '#ffffff', border: '1px solid #e4e6e8', borderRadius: 14,
          boxShadow: '0 4px 24px rgba(0,0,0,0.08)', padding: '4px 6px',
        }}>
          {/* The pencil: the only way into edit mode on a touch screen. It is not
              rendered on a mouse (nothing to unlock there) and not while the
              edit lock is on, because that lock outranks it. */}
          {canEdit && (touch || narrow) && !isEditLocked && !phone && (
            <button onClick={() => setTouchEdit(v => !v)} aria-pressed={touchEdit}
              title={touchEdit ? 'Editing - tap to go back to reading' : 'Reading only - tap to edit'} style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '0 10px', height: 30, borderRadius: 8, border: 'none',
              background: touchEdit ? '#fef3c7' : 'transparent',
              color: touchEdit ? '#92400e' : '#64748b',
              cursor: 'pointer', fontSize: 13, fontWeight: touchEdit ? 600 : 400,
              transition: 'all 0.1s', fontFamily: 'inherit', flexShrink: 0,
            }}>
              <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
              <span className="sd-btn-label">{touchEdit ? 'Editing' : 'Read'}</span>
            </button>
          )}

          {/* The Code button is gone from the bar (owner 2026-10-14: never used, the
              Share panel's downloads are enough); this divider only fences the pencil. */}
          {canEdit && (touch || narrow) && !isEditLocked && !phone && <div className="sd-divider sd-hide-tablet" style={{ width: 1, height: 18, background: '#e4e6e8', flexShrink: 0, margin: '0 2px' }} />}

          {/* Fit button */}
          <button className={`sd-hide-mobile${fitted ? ' is-on' : ''}`} onClick={fitNow}
            title={fitted ? 'Already fitted to the screen' : 'Fit the diagram to the screen'} style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '0 10px', height: 30, borderRadius: 8, border: 'none',
            background: fitted ? '#f1f5f9' : 'transparent', color: fitted ? '#1e293b' : '#64748b',
            cursor: 'pointer', fontSize: 13, fontWeight: fitted ? 600 : 400,
            transition: 'all 0.1s', fontFamily: 'inherit',
          }}
            onMouseEnter={e => (e.currentTarget.style.background = '#f1f5f9')}
            onMouseLeave={e => (e.currentTarget.style.background = fitted ? '#f1f5f9' : 'transparent')}
          >
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>
            </svg>
            <span className="sd-btn-label">Fit</span>
          </button>

          <button className="sd-hide-mobile sd-show-mobile" onClick={() => setPlaying(!playing)}
            title={playing ? 'Stop the flowing dots' : 'Play the flowing dots'} style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '0 10px', height: 30, borderRadius: 8, border: 'none',
            background: playing ? '#f1f5f9' : 'transparent', color: playing ? '#1e293b' : '#64748b',
            cursor: 'pointer', fontSize: 13, fontWeight: playing ? 600 : 400,
            transition: 'all 0.1s', fontFamily: 'inherit',
          }}
            onMouseEnter={e => (e.currentTarget.style.background = '#f1f5f9')}
            onMouseLeave={e => (e.currentTarget.style.background = playing ? '#f1f5f9' : 'transparent')}
          >
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              {playing ? <><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></>
                       : <path d="M7 4.5v15l12-7.5z"/>}
            </svg>
            <span className="sd-btn-label">{playing ? 'Pause' : 'Play'}</span>
          </button>

          {/* Arrange and undo are the owner's; a visitor has no group here to fence,
              and an empty group gets no fence either, or 2 dividers meet (owner 2026-10-14). */}
          {canEditNow && (BETA || canUndo || canRedo) && <div className="sd-divider sd-hide-tablet" style={{ width: 1, height: 18, background: '#e4e6e8', flexShrink: 0, margin: '0 2px' }} />}


          {/* Auto-arrange is a Beta feature (owner 2026-10-11): only with ?beta=1. */}
          {canEditNow && BETA && <div ref={arrangeRef} style={{ position: 'relative' }}>
            <button className="sd-hide-mobile sd-show-mobile sd-hide-tablet" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setArrangeMenu(m => m ? null : { top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - 226)) }) }} title="Arrange the layout" style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '0 10px', height: 30, borderRadius: 8, border: 'none',
              background: 'transparent', color: '#64748b',
              cursor: 'pointer', fontSize: 13, fontWeight: 400,
              transition: 'all 0.1s', fontFamily: 'inherit',
            }}
              onMouseEnter={e => (e.currentTarget.style.background = '#f1f5f9')}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            >
              <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><path d="M10 6.5h4M17.5 10v4M6.5 10v7.5H10"/>
              </svg>
              <span className="sd-btn-label">Arrange</span>
            </button>
            {arrangeMenu && <div role="menu" style={{ position: 'fixed', top: arrangeMenu.top, left: arrangeMenu.left, zIndex: 1000, minWidth: 210, padding: 4, background: '#fff', border: '1px solid #e4e6e8', borderRadius: 10, boxShadow: '0 8px 24px rgba(15,23,42,0.12)' }}>
              {[['fan', 'Fan out', 'Branches spread to the right'], ['rows', 'Rows', 'Tight, left to right']].map(([style, name, sub]) => (
                <button key={style} role="menuitem" onClick={() => { onArrange && onArrange(style); setArrangeMenu(null) }} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '7px 10px', border: 'none', borderRadius: 7, background: 'transparent', cursor: 'pointer', fontFamily: 'inherit' }}
                  onMouseEnter={e => (e.currentTarget.style.background = '#f1f5f9')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>{name}</div>
                  <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 1 }}>{sub}</div>
                </button>
              ))}
            </div>}
          </div>}


          {/* Undo / redo. They appear once there IS something to undo, so a
              freshly opened diagram keeps a clean toolbar, and each button dims
              when its own direction is empty. */}
          {canEditNow && (canUndo || canRedo) && [
            { key: 'undo', label: 'Undo', on: onUndo, enabled: canUndo, hint: 'Undo (Cmd+Z)', d: 'M3 10h13a5 5 0 0 1 0 10h-1M3 10l4-4M3 10l4 4' },
            { key: 'redo', label: 'Redo', on: onRedo, enabled: canRedo, hint: 'Redo (Cmd+Shift+Z)', d: 'M21 10H8a5 5 0 0 0 0 10h1M21 10l-4-4M21 10l-4 4' },
          ].map(b => (
            <button key={b.key} onClick={() => b.enabled && b.on && b.on()} disabled={!b.enabled} title={b.hint}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '0 10px', height: 30, borderRadius: 8, border: 'none',
                background: 'transparent', color: b.enabled ? '#64748b' : '#cbd5e1',
                cursor: b.enabled ? 'pointer' : 'default', fontSize: 13, fontWeight: 400,
                transition: 'all 0.1s', fontFamily: 'inherit', flexShrink: 0,
              }}
              onMouseEnter={e => { if (b.enabled) e.currentTarget.style.background = '#f1f5f9' }}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            >
              <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d={b.d} />
              </svg>
              <span className="sd-btn-label">{b.label}</span>
            </button>
          ))}

          <div className="sd-divider" style={{ width: 1, height: 18, background: '#e4e6e8', flexShrink: 0, margin: '0 2px' }} />

          {/* Steps toggle */}
          <button className={showSteps ? "is-on" : ""} onClick={() => setShowSteps(v => !v)} style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '0 10px', height: 30, borderRadius: 8, border: 'none',
            background: showSteps ? '#f1f5f9' : 'transparent',
            color: showSteps ? '#1e293b' : '#64748b',
            cursor: 'pointer', fontSize: 13, fontWeight: showSteps ? 600 : 400,
            transition: 'all 0.1s', fontFamily: 'inherit',
          }}
            onMouseEnter={e => { if (!showSteps) e.currentTarget.style.background = '#f1f5f9' }}
            onMouseLeave={e => { if (!showSteps) e.currentTarget.style.background = 'transparent' }}
          >
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <line x1="10" y1="6" x2="21" y2="6"/><line x1="10" y1="12" x2="21" y2="12"/><line x1="10" y1="18" x2="21" y2="18"/>
              <path d="M4 6h1v4"/><path d="M4 10h2"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/>
            </svg>
            <span className="sd-btn-label">Steps</span>
          </button>

          {/* Notes toggle - a caption under every box is a wall of text when you only
              want the shape of the diagram. */}
          <button className={showNotes ? "is-on" : ""} onClick={() => setShowNotes(v => !v)}
            title={showNotes ? 'Hide the note under each node' : 'Show the note under each node'} style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '0 10px', height: 30, borderRadius: 8, border: 'none',
            background: showNotes ? '#f1f5f9' : 'transparent',
            color: showNotes ? '#1e293b' : '#64748b',
            cursor: 'pointer', fontSize: 13, fontWeight: showNotes ? 600 : 400,
            transition: 'all 0.1s', fontFamily: 'inherit',
          }}
            onMouseEnter={e => { if (!showNotes) e.currentTarget.style.background = '#f1f5f9' }}
            onMouseLeave={e => { if (!showNotes) e.currentTarget.style.background = 'transparent' }}
          >
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>
              <line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>
            </svg>
            <span className="sd-btn-label">Notes</span>
          </button>

          {/* Kept on a phone: Steps and the badge style are the 2 actions left in
              the bar there, and without a line between them they read as 1 control. */}
          <div className="sd-divider sd-divider-phone sd-hide-tablet" style={{ width: 1, height: 18, background: '#e4e6e8', flexShrink: 0, margin: '0 2px' }} />

          {/* Badge style cycle: silver -> color -> dark -> plain */}
          <button className="sd-hide-tablet" onClick={() => {
            const order = ['silver', 'color', 'dark', 'plain']
            setBadgeMode(m => order[(order.indexOf(m) + 1) % order.length])
          }} style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '0 10px', height: 30, borderRadius: 8, border: 'none',
            background: 'transparent', color: '#64748b',
            cursor: 'pointer', fontSize: 13, fontWeight: 400,
            transition: 'all 0.1s', fontFamily: 'inherit',
          }}
            onMouseEnter={e => (e.currentTarget.style.background = '#f1f5f9')}
            onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            title="Cycle badge style"
          >
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>
            </svg>
            <span className="sd-btn-label">{{ silver: 'Silver', color: 'Color', dark: 'Dark', plain: 'Plain' }[badgeMode]}</span>
          </button>

          {canEdit && <div className="sd-divider sd-divider-phone" style={{ width: 1, height: 18, background: '#e4e6e8', flexShrink: 0, margin: '0 2px' }} />}

          {/* Share toggle */}
          {canEdit && <button className={showSharePanel ? "is-on" : ""} onClick={() => { if (!showSharePanel) onShareOpen?.(); setShowSharePanel(v => !v) }} style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '0 10px', height: 30, borderRadius: 8, border: 'none',
            background: showSharePanel ? '#f1f5f9' : 'transparent',
            color: showSharePanel ? '#1e293b' : '#64748b',
            cursor: 'pointer', fontSize: 13, fontWeight: showSharePanel ? 600 : 400,
            transition: 'all 0.1s', fontFamily: 'inherit',
          }}
            onMouseEnter={e => { if (!showSharePanel) e.currentTarget.style.background = '#f1f5f9' }}
            onMouseLeave={e => { if (!showSharePanel) e.currentTarget.style.background = 'transparent' }}
          >
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/>
            </svg>
            <span className="sd-btn-label">Share</span>
          </button>}

          {/* Delete lives last, past Share, and always behind a modal, because
              it is the one destructive action in this bar. It is a SOFT delete -
              the row is stamped deleted_at and kept in trash, so a mistake is
              recoverable. Ownership is decided in App: the handler is only
              passed down when you can actually edit, so there is one gate,
              not two. */}
          {/* Lock. Both locks are off on a new flow. The delete lock keeps
              Delete inert until it is turned off - a second, deliberate action.
              The edit lock freezes the flow for everyone - agents over MCP and
              the API, and the owner's own hands on this canvas. The button
              shows the tighter state and opens a menu with one switch per lock. */}
          {onSetLocks && <div ref={lockRef} className="sd-hide-mobile" style={{ position: 'relative', flexShrink: 0 }}>
            <button aria-haspopup="menu" aria-expanded={!!lockMenu}
              onClick={e => { const r = e.currentTarget.getBoundingClientRect(); const left = Math.max(8, Math.min(r.right - 340, window.innerWidth - 348)); setLockMenu(lockMenu ? null : { top: r.bottom + 10, left, caret: Math.max(16, Math.min(r.left + r.width / 2 - left - 6, 300)) }) }}
              title={isLocked || isEditLocked ? 'Locked - open to see which lock is on and lift one' : 'Both locks are off - open to lock delete or edits'} style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '0 10px', height: 30, borderRadius: 8, border: 'none',
              background: lockMenu ? '#e0eaff' : isLocked || isEditLocked ? '#fef3c7' : 'transparent',
              color: lockMenu ? '#1d4ed8' : isLocked || isEditLocked ? '#92400e' : '#64748b',
              cursor: 'pointer', fontSize: 13, fontWeight: lockMenu || isLocked || isEditLocked ? 600 : 400,
              transition: 'all 0.1s', fontFamily: 'inherit', flexShrink: 0,
            }}
              onMouseEnter={e => { if (!(isLocked || isEditLocked)) e.currentTarget.style.background = '#f1f5f9' }}
              onMouseLeave={e => { if (!(isLocked || isEditLocked || lockMenu)) e.currentTarget.style.background = 'transparent' }}
            >
              <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" />
                {isLocked || isEditLocked ? <path d="M7 11V7a5 5 0 0 1 10 0v4" /> : <path d="M7 11V7a5 5 0 0 1 9.9-1" />}
              </svg>
              <span className="sd-btn-label">{isLocked || isEditLocked ? 'Locked' : 'Lock'}</span>
            </button>
            {lockMenu && <div role="menu" style={{ position: 'fixed', top: lockMenu.top, left: lockMenu.left, zIndex: 1000, width: 340, boxSizing: 'border-box', padding: '10px 18px', background: '#fff', border: '1px solid #eef0f3', borderRadius: 16, boxShadow: '0 16px 40px rgba(15,23,42,0.14)' }}>
              <span aria-hidden="true" style={{ position: 'absolute', top: -6, left: lockMenu.caret, width: 12, height: 12, background: '#fff', borderLeft: '1px solid #eef0f3', borderTop: '1px solid #eef0f3', transform: 'rotate(45deg)' }} />
              <div>
                {/* A passcode lock needs the link public (the server publishes it),
                    so Publish is only a choice while Lock access is off. */}
                {onToggleVisibility && !(hasPasscode || passOpen) && <SwitchRow on={!!isDiagramPublic} name="Publish" onClick={onToggleVisibility}
                  sub={isDiagramPublic ? 'Anyone with the link can open it' : 'Only you can open it'}
                  icon={<svg {...ICON}><circle cx="12" cy="12" r="10" /><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></svg>} />}
                {onSetPasscode && <SwitchRow on={hasPasscode || passOpen} name="Lock access" icon={<EyeIcon />} onClick={toggleAccess}
                  sub={hasPasscode ? 'Viewers need the passcode' : 'Anyone with the link views it'} />}
                {onSetPasscode && (hasPasscode || passOpen) && <div style={{ padding: '4px 0 12px 48px' }}><PasscodeField on={hasPasscode} current={passcode} onSave={savePasscode} /></div>}
                <SwitchRow on={isLocked} name="Lock delete" onClick={() => onSetLocks({ locked: !isLocked })}
                  sub={isLocked ? 'Nobody can delete it' : 'Only you can delete it'}
                  icon={<svg {...ICON}><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" /></svg>} />
                <SwitchRow on={isEditLocked} name="Lock edit" onClick={() => onSetLocks({ edit_locked: !isEditLocked })}
                  sub={isEditLocked ? 'Nobody can edit it' : 'You and agents can edit it'}
                  icon={<svg {...ICON}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>} />
              </div>
            </div>}
          </div>}

          {onDeleteDiagram && (
            <button className="sd-hide-mobile" onClick={() => !isLocked && setConfirmDelete(true)} disabled={isLocked}
              title={isLocked ? 'Delete locked - lift the delete lock under Lock first' : 'Delete this diagram'} style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '0 10px', height: 30, borderRadius: 8, border: 'none',
              background: 'transparent', color: isLocked ? '#cbd5e1' : '#dc2626',
              cursor: isLocked ? 'not-allowed' : 'pointer', fontSize: 13, fontWeight: 400,
              transition: 'all 0.1s', fontFamily: 'inherit', flexShrink: 0,
            }}
              onMouseEnter={e => { if (!isLocked) e.currentTarget.style.background = '#fef2f2' }}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            >
              <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                <line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" />
              </svg>
              <span className="sd-btn-label">Delete</span>
            </button>
          )}


        </div>)}
      </header>
      )}

      {/* Body - canvas */}
      <div style={{ flex: 1, display: 'flex', position: 'relative', overflow: 'hidden' }}>

        <UnlockReveal ready={nodes.length > 0} />
        {/* Canvas */}
        <div style={{ flex: 1, position: 'relative', background: '#ffffff' }}>
          <ShowNotesContext.Provider value={showNotes}>
          <ShowArrowsContext.Provider value={showArrows}>
          <ShowBadgeXContext.Provider value={showBadgeX}>
          <TagsAboveContext.Provider value={tagsAbove}>
          <FontsContext.Provider value={drawFonts}>
          <NoteEditContext.Provider value={viewOnly ? null : onNoteChange || null}>
          <NodeResizeContext.Provider value={viewOnly || levelView || sizing !== 'custom' ? null : onNodeResize || null}>
          <IconResizeContext.Provider value={viewOnly || levelView ? null : onIconResize || null}>
          <ReactFlow
            className={`${showSteps ? 'sd-steps-on ' : ''}${flowing ? '' : 'sd-still '}${canEdit && !viewOnly ? '' : 'sd-reading '}sd-badge-${badgeMode}`}
            nodes={canvasNodes} edges={canvasEdges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
            onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
            onNodeDragStop={onNodeDragStop}
            /* A card opens the read-only detail panel - desktop and iPad, never
               a phone (owner rule 2026-10-08). This fires even when the card
               itself is not selectable (fingerOnly below): NodeWrapper calls
               onClick unconditionally, gated only on isSelectable for the
               SELECTION it also makes (node_modules/@xyflow/react/dist/esm/
               index.js, onSelectNodeHandler, ~line 2169). Lane and marker
               nodes are not cards, so they are excluded by type. */
            onNodeClick={(_e, node) => {
              if (phone) return
              // The Start pill is the current's own control (owner 2026-10-09):
              // clicking it opens the speed and amount presets, for the owner only.
              if (node.type === 'marker') { if (onCurrentChange) { setCardId(null); setCurrentOpen(true) } return }
              if (node.type === 'awsNode') { setCurrentOpen(false); setCardId(node.id) }
            }}
            onPaneClick={e => { setCardId(null); setStepId(null); setCurrentOpen(false); onPaneTap?.(e) }}
            /* Cmd/Ctrl is reserved for snap-align while dragging, so additive
               multi-select moves to Shift (box-select already uses Shift). */
            multiSelectionKeyCode="Shift"
            /* Delete as well as Backspace, because Delete is the key people
               reach for and React Flow only listens for Backspace by default.
               A visitor gets neither. */
            deleteKeyCode={canEdit && !viewOnly ? ['Backspace', 'Delete'] : null}
            /* It removes a LINE and only a line. A card dropped here would go
               from the canvas but not from the row, and be back on reload. */
            onBeforeDelete={({ edges: dying }) => Promise.resolve({ nodes: [], edges: dying })}
            onInit={inst => { rfInstanceRef.current = inst; setTimeout(() => { inst.fitView({ padding: 0.15 }); setFitted(true) }, 0) }}
            /* event is null when react-flow moves the viewport itself (fitView),
               and set when a finger or wheel did it - only the latter un-fits. */
            onMove={(event) => { if (event) setFitted(false) }}
            onMoveEnd={(_, viewport) => flashZoomHud(viewport.zoom)}
            fitView fitViewOptions={{ padding: 0.15 }}
            /* A reader selects: clicking a card lights every line in and out of
               it, which is how you follow a path on someone else's diagram.
               Nothing moves - the drag handles on a line only exist when the
               owner's onEndMove/onBendMove are threaded into its data. On a
               phone even selecting is off: a finger is wider than a card. */
            nodesDraggable={canEdit && !viewOnly && !levelView} elementsSelectable={!fingerOnly}
            /* The owner draws a line Forensic style: hover a card, drag from a
               side dot, and it snaps onto any card within 34 px. */
            nodesConnectable={!!onConnect && canEdit && !viewOnly} onConnect={onConnect}
            /* Missed every dot? Dropped anywhere on a card's body still snaps onto it. */
            onConnectEnd={(e, c) => {
              if (c.isValid || !c.fromNode || !onConnect) return
              const pt = e.changedTouches?.[0] || e
              // A drop on a card's body connects to the card; on open band, to
              // the section under the pointer, else its lane (c.pointer is in
              // canvas units).
              const p = c.pointer, inside = n => p && p.x >= n.position.x && p.x < n.position.x + n.width && p.y >= n.position.y && p.y < n.position.y + n.height
              const id = document.elementFromPoint(pt.clientX, pt.clientY)?.closest('.react-flow__node-awsNode')?.dataset.id
                || nodes.find(n => n.type === 'laneEnd' && inside(n))?.id || nodes.find(n => n.type === 'lane' && inside(n))?.id
              if (id && id !== c.fromNode.id) onConnect({ source: c.fromNode.id, sourceHandle: c.fromHandle?.id, target: id })
            }}
            connectionMode="loose" connectionRadius={34} connectionLineType="straight"
            connectionLineStyle={{ stroke: '#2d7ff9', strokeWidth: 2.4 }}
            /* 2 fingers on the trackpad pan the canvas in any direction, the way
               Sequences and Mindmaps do; pinch or Cmd + wheel zooms. A middle or
               right drag pans too, as in Mindmaps, so the browser menu stays
               shut on the canvas (never in a text field). */
            panOnDrag={[0, 1, 2]}
            onContextMenu={e => { if (!e.target.closest('input, textarea, [contenteditable="true"]')) e.preventDefault() }}
            /* React Flow will not pan from a draggable card, so a middle or
               right drag that starts on one moves the view by hand. */
            onPointerDown={e => {
              const rf = rfInstanceRef.current
              if ((e.button !== 1 && e.button !== 2) || !rf || !e.target.closest('.react-flow__node')) return
              e.preventDefault()
              let last = { x: e.clientX, y: e.clientY }
              const move = ev => {
                const v = rf.getViewport()
                rf.setViewport({ x: v.x + ev.clientX - last.x, y: v.y + ev.clientY - last.y, zoom: v.zoom })
                last = { x: ev.clientX, y: ev.clientY }
              }
              const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.style.cursor = '' }
              window.addEventListener('pointermove', move)
              window.addEventListener('pointerup', up)
              document.body.style.cursor = 'grabbing'
            }}
            panOnScroll panOnScrollMode="free" panOnScrollSpeed={1} zoomOnScroll={false} zoomOnDoubleClick={false} minZoom={narrow ? 0.04 : 0.2 / scale} maxZoom={2.5}
            proOptions={{ hideAttribution: true }}
          >
            <Background variant="dots" gap={24} size={1} color="#e6e8eb" />
            <SnapGuides guides={snapGuides} />
          </ReactFlow>
          </IconResizeContext.Provider>
          </NodeResizeContext.Provider>
          </NoteEditContext.Provider>
          </FontsContext.Provider>
          </TagsAboveContext.Provider>
          </ShowBadgeXContext.Provider>
          </ShowArrowsContext.Provider>
          </ShowNotesContext.Provider>
          {showLegend && <Legend rows={legend} />}

          {/* Info card overlay - what it tests + goal, pinned top-left of the canvas.
              Tap it to fold it into a badge so the diagram gets the whole screen.

              For the owner the badge is ALSO the way into the current, because
              not every diagram draws a Start pill - a swimlane diagram has none
              (owner 2026-10-09: "some graphs has no start, pls make sure show
              when click on i", "speed and currents count"). So the owner's click
              opens the right panel, which carries this same summary above the
              presets; a visitor's click still unfolds the card on the canvas. */}
          {(summary || currentControl) && (infoOpen && summary ? (
            <div className="sd-info-card" role="button" tabIndex={0}
              aria-expanded="true" aria-label="Hide the diagram summary"
              onClick={() => setInfoOpen(false)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setInfoOpen(false) } }}
              style={{
                position: 'absolute', top: 16, left: 16, maxWidth: 340, zIndex: 40,
                background: '#ffffff', color: '#1a2129', borderRadius: 0,
                padding: '14px 16px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                border: '1px solid #e4e6e8', cursor: 'pointer',
              }}>
              {activeDiagram?.pattern && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 9.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#6b7280', marginBottom: 3 }}>What it tests</div>
                  <div style={{ fontSize: 12, fontWeight: 600, lineHeight: 1.45, color: '#1a1a1a' }}>{activeDiagram.pattern}</div>
                </div>
              )}
              {activeDiagram?.description && (
                <div>
                  <div style={{ fontSize: 9.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#6b7280', marginBottom: 3 }}>Goal</div>
                  <div style={{ fontSize: 12, lineHeight: 1.5, color: '#444' }}>{activeDiagram.description}</div>
                </div>
              )}
              {/* Chevron, so it reads as foldable before anyone taps it. */}
              <span className="sd-info-fold" aria-hidden="true" style={{
                position: 'absolute', top: 8, right: 8, width: 18, height: 18, borderRadius: 5,
                display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9aa0a6',
              }}>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="18 15 12 9 6 15" /></svg>
              </span>
            </div>
          ) : (
            <button type="button" className="sd-info-badge"
              aria-expanded={currentControl ? String(currentOpen) : "false"}
              aria-label={currentControl ? "Control the current - speed and amount" : "Show the diagram summary"}
              title={currentControl ? "Control the current - speed and amount" : "Show the diagram summary"}
              onClick={() => { if (currentControl) { setCardId(null); setCurrentOpen(true) } else setInfoOpen(true) }}
              style={{
                position: 'absolute', top: 16, left: 16, zIndex: 40,
                width: 34, height: 34, borderRadius: '50%', padding: 0,
                background: '#ffffff', border: '1px solid #e4e6e8', color: '#4b5563',
                boxShadow: '0 2px 10px rgba(0,0,0,0.10)', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
            </button>
          ))}

          {drill && (
            <div data-testid="drill-bar" style={{
              position: 'absolute', top: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 45,
              display: 'flex', alignItems: 'center', gap: 8, maxWidth: 'calc(100% - 120px)',
              background: '#ffffff', border: '1px solid #e4e6e8', borderRadius: 999, padding: '6px 14px 6px 6px',
              fontSize: 13, color: '#0f172a', boxShadow: '0 2px 10px rgba(0,0,0,0.10)', whiteSpace: 'nowrap',
            }}>
              <button type="button" className="sd-keep-bg" onClick={onDrillBack} title="Back to main diagram" style={{
                background: '#f1f5f9', border: 'none', borderRadius: 999, padding: '5px 12px', fontSize: 13, color: '#0f172a', cursor: 'pointer',
              }}>← Main diagram</button>
              <span style={{ color: '#9aa0a6' }}>/</span>
              <span style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis' }}>{drill.title}</span>
            </div>
          )}

          {/* Zoom HUD */}
          <div ref={zoomHudRef} style={{
            position: 'absolute', bottom: 80, left: '50%', transform: 'translateX(-50%)',
            background: 'rgba(10,10,15,0.72)', backdropFilter: 'blur(12px)',
            color: '#fff', borderRadius: 100, padding: '7px 20px',
            fontSize: 15, fontWeight: 700, letterSpacing: '0.02em',
            opacity: 0, transition: 'opacity 0.2s ease', pointerEvents: 'none',
            zIndex: 50, boxShadow: '0 2px 16px rgba(0,0,0,0.3)',
          }} />

        </div>

        {/* History panel (right side): every saved version, newest first */}
        {showHistoryPanel && (
          <div className="sd-history-panel" style={PANEL}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <div style={PANEL_CAPTION}>History</div>
              <button onClick={() => setShowHistoryPanel(false)} aria-label="Close" style={PANEL_CLOSE}>✕</button>
            </div>

            {historyLoading && (
              <div style={{ padding: '0 0 16px', fontSize: 13, color: '#6b7280' }}>Loading...</div>
            )}

            {!historyLoading && historyError && (
              <div style={{ padding: '0 0 16px', fontSize: 13, color: '#dc2626' }}>{historyError}</div>
            )}

            {!historyLoading && !historyError && versions.length === 0 && (
              <div style={{ padding: '0 0 16px', fontSize: 13, color: '#6b7280', lineHeight: 1.6 }}>
                No versions yet. Every change from here on is kept.
              </div>
            )}

            {!historyLoading && !historyError && restoreError && (
              <div style={{ padding: '0 0 12px', fontSize: 12, color: '#dc2626', lineHeight: 1.5 }}>{restoreError}</div>
            )}

            {!historyLoading && versions.map(v => {
              const isLayout = v.kind === 'layout'
              const showTitle = v.title && v.title !== activeDiagram?.title
              return (
                <div key={v.id} style={{ padding: '12px 0', borderTop: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#1a2129' }}>{versionTime(v.saved_at)}</span>
                    <span style={{
                      fontSize: 9.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em',
                      padding: '2px 8px', borderRadius: 999,
                      background: isLayout ? '#f1f5f9' : '#eff6ff',
                      color: isLayout ? '#475569' : '#2563eb',
                      border: `1px solid ${isLayout ? '#e2e8f0' : '#bfdbfe'}`,
                    }}>{isLayout ? 'Layout' : 'Content'}</span>
                    {/* Restore sits on the time line, pushed to the right, so a
                        row is 2 lines and the list shows twice as many versions. */}
                    <button
                      onClick={() => handleRestore(v)}
                      disabled={!!restoringId}
                      style={{
                        marginLeft: 'auto', padding: '4px 12px', border: '1px solid #e4e6e8', borderRadius: 8,
                        background: restoringId === v.id ? '#f4f5f7' : '#ffffff', cursor: restoringId ? 'not-allowed' : 'pointer',
                        fontSize: 12, fontWeight: 600, fontFamily: 'inherit', color: '#1a2129',
                      }}
                    >{restoringId === v.id ? 'Restoring...' : 'Restore'}</button>
                  </div>
                  {showTitle && <div style={{ fontSize: 12, fontWeight: 600, color: '#334155', marginBottom: 2 }}>{v.title}</div>}
                  {v.reason && <div style={{ fontSize: 11.5, color: '#6b7280', marginBottom: 6, lineHeight: 1.4 }}>{`Before: ${v.reason}`}</div>}
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>{`${v.node_count} node${v.node_count === 1 ? '' : 's'}, ${v.edge_count} edge${v.edge_count === 1 ? '' : 's'}`}</div>
                </div>
              )
            })}
          </div>
        )}

        {/* Card panel (right side): a clicked card's name, info, note and
            every connection, read-only. Desktop and iPad only - never a phone -
            and never alongside Share or History (owner rule 2026-10-08). */}
        {/* Colour panel (right side): a picked panel or section, owner only. */}
        {bandPick && onBandColor && !phone && (
          <BandPanel band={bandPick} onColor={onBandColor} />
        )}

        {card && !phone && (
          <CardPanel node={card} nodes={nodes} edges={edges} onPick={setCardId} onClose={() => setCardId(null)}
            onFormat={onCurrentChange && !narrow ? () => { setCardId(null); setCurrentOpen(true) } : undefined}
            onDrill={card?.data?.hasDrill && onDrill ? () => { setCardId(null); onDrill(card.id) } : undefined} />
        )}

        {step && !phone && (
          <StepPanel edge={step} nodes={nodes} onPick={setCardId} onClose={() => setStepId(null)} />
        )}

        {/* Current panel (right side): the speed and the number of small dots,
            opened by clicking the Start here pill. Owner only, and never
            alongside Share or History - the same 1 extra panel slot. It also
            holds the Arrows and Legend switches and the History row. */}
        {currentOpen && !card && !narrow && onCurrentChange && (
          <CurrentPanel value={current} onChange={onCurrentChange} onClose={() => setCurrentOpen(false)}
            sizing={sizing} onSizing={onSizingChange} fonts={fonts} onFonts={onFontsChange} layout={layout} onLayout={onLayoutChange}
            pattern={activeDiagram?.pattern} description={activeDiagram?.description}
            showArrows={showArrows} onArrows={setShowArrows} showLegend={showLegend} onLegend={setShowLegend} hasLegend={legend.length > 0}
            onHistory={onRestored ? () => { setCurrentOpen(false); setShowHistoryPanel(true) } : undefined} />
        )}

        {/* Share panel (right side) */}
        {showSharePanel && (
          <div className="sd-share-panel" style={PANEL}>
            <div style={{ ...PANEL_CAPTION, marginBottom: 16 }}>Export & Share</div>


            {/* Sneak peek: the exact 1200x630 card Slack, iMessage and X will
                render for this link. Shown only for a saved design with a slug -
                an unsaved or pasted diagram has no public URL to preview. */}
            {canEdit && shareSlug && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#6b7280', marginBottom: 6 }}>Link preview</div>
                <img
                  /* Keyed on visibility: the card the browser fetched while the
                     design was private is the generic one, and it must reload the
                     instant the design is published. */
                  src={`/api/og?name=${encodeURIComponent(shareSlug)}&v=${isDiagramPublic ? 'public' : 'private'}`}
                  alt="Share card preview"
                  width={208} height={109}
                  style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 8, border: '1px solid #e2e8f0', background: '#fff' }}
                  onError={e => { e.currentTarget.style.display = 'none' }}
                />
                <div style={{ fontSize: 10, color: '#6b7280', marginTop: 6, wordBreak: 'break-all', lineHeight: 1.4 }}>{shareUrl}</div>
              </div>
            )}

            {/* Download grid - exact diagrams app colors */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
              <button onClick={exportPng}
                style={{ background: '#FF6188', color: '#221F22', cursor: 'pointer', padding: '7px 0', fontSize: 11, fontWeight: 600, borderRadius: 12, border: 'none', transition: 'all 0.1s', fontFamily: 'inherit' }}
                onMouseEnter={e => (e.currentTarget.style.filter = 'brightness(1.1)')}
                onMouseLeave={e => (e.currentTarget.style.filter = 'none')}
              >PNG</button>
              <button onClick={exportWebp} title="Same picture as the PNG, about a third of the size"
                style={{ background: '#78DCE8', color: '#221F22', cursor: 'pointer', padding: '7px 0', fontSize: 11, fontWeight: 600, borderRadius: 12, border: 'none', transition: 'all 0.1s', fontFamily: 'inherit' }}
                onMouseEnter={e => (e.currentTarget.style.filter = 'brightness(1.1)')}
                onMouseLeave={e => (e.currentTarget.style.filter = 'none')}
              >WebP</button>
              <button onClick={exportGif} title="Animated - records the flowing dots, autoplays in Slack and GitHub"
                style={{ background: '#AB9DF2', color: '#221F22', cursor: 'pointer', padding: '7px 0', fontSize: 11, fontWeight: 600, borderRadius: 12, border: 'none', transition: 'all 0.1s', fontFamily: 'inherit' }}
                onMouseEnter={e => (e.currentTarget.style.filter = 'brightness(1.1)')}
                onMouseLeave={e => (e.currentTarget.style.filter = 'none')}
              >GIF</button>
              <button onClick={exportCode}
                style={{ background: '#FC9867', color: '#221F22', cursor: 'pointer', padding: '7px 0', fontSize: 11, fontWeight: 600, borderRadius: 12, border: 'none', transition: 'all 0.1s', fontFamily: 'inherit' }}
                onMouseEnter={e => (e.currentTarget.style.filter = 'brightness(1.1)')}
                onMouseLeave={e => (e.currentTarget.style.filter = 'none')}
              >Code</button>
              {canEdit && <button onClick={copyLink}
                style={{ background: copiedLink ? '#A9DC76' : '#FFD866', color: '#221F22', cursor: 'pointer', padding: '7px 0', fontSize: 11, fontWeight: 600, borderRadius: 12, border: 'none', transition: 'all 0.1s', fontFamily: 'inherit' }}
                onMouseEnter={e => (e.currentTarget.style.filter = 'brightness(1.1)')}
                onMouseLeave={e => (e.currentTarget.style.filter = 'none')}
              >{copiedLink ? 'Copied!' : 'Link'}</button>}
              {canEdit && <button onClick={exportJson}
                style={{ background: '#A9DC76', color: '#221F22', cursor: 'pointer', padding: '7px 0', fontSize: 11, fontWeight: 600, borderRadius: 12, border: 'none', transition: 'all 0.1s', fontFamily: 'inherit' }}
                onMouseEnter={e => (e.currentTarget.style.filter = 'brightness(1.1)')}
                onMouseLeave={e => (e.currentTarget.style.filter = 'none')}
              >JSON</button>}
              {canEdit && <button onClick={shareAction}
                style={{ background: copiedShare ? '#A9DC76' : '#78DCE8', color: '#221F22', cursor: 'pointer', padding: '7px 0', fontSize: 11, fontWeight: 600, borderRadius: 12, border: 'none', transition: 'all 0.1s', fontFamily: 'inherit' }}
                onMouseEnter={e => (e.currentTarget.style.filter = 'brightness(1.1)')}
                onMouseLeave={e => (e.currentTarget.style.filter = 'none')}
              >{copiedShare ? 'Shared!' : 'Share'}</button>}
              {canEdit && <button onClick={copyCode}
                style={{ background: copiedCode ? '#A9DC76' : '#AB9DF2', color: '#221F22', cursor: 'pointer', padding: '7px 0', fontSize: 11, fontWeight: 600, borderRadius: 12, border: 'none', transition: 'all 0.1s', fontFamily: 'inherit' }}
                onMouseEnter={e => (e.currentTarget.style.filter = 'brightness(1.1)')}
                onMouseLeave={e => (e.currentTarget.style.filter = 'none')}
              >{copiedCode ? 'Copied!' : 'Copy'}</button>}
              {/* The exports above are pictures of the diagram. This one is the
                  diagram: real shapes and bound arrows with the logos embedded,
                  so it can be opened and kept working on in Excalidraw. Plain
                  link, not a blob - the owner's session cookie rides along on a
                  same-origin navigation and the server does the rendering. */}
              {canEdit && activeDiagram?.id && (
                <a href={`/api/flows/${activeDiagram.id}?format=excalidraw`} download
                  title="An editable .excalidraw scene - every card a real shape with its logo, every edge a bound arrow"
                  style={{ background: '#FF6188', color: '#221F22', cursor: 'pointer', padding: '7px 0', fontSize: 11, fontWeight: 600, borderRadius: 12, border: 'none', transition: 'all 0.1s', fontFamily: 'inherit', textAlign: 'center', textDecoration: 'none' }}
                  onMouseEnter={e => (e.currentTarget.style.filter = 'brightness(1.1)')}
                  onMouseLeave={e => (e.currentTarget.style.filter = 'none')}
                >Excalidraw</a>
              )}
              {/* Lucidchart File > Import takes this file on any account. It is
                  the draw.io format on the wire, since Lucid's own .lucid format
                  would need an OAuth'd import API. */}
              {canEdit && activeDiagram?.id && (
                <a href={`/api/flows/${activeDiagram.id}?format=drawio`} download
                  title="A Lucidchart file - in Lucidchart, File > Import"
                  style={{ background: '#FC9867', color: '#221F22', cursor: 'pointer', padding: '7px 0', fontSize: 11, fontWeight: 600, borderRadius: 12, border: 'none', transition: 'all 0.1s', fontFamily: 'inherit', textAlign: 'center', textDecoration: 'none' }}
                  onMouseEnter={e => (e.currentTarget.style.filter = 'brightness(1.1)')}
                  onMouseLeave={e => (e.currentTarget.style.filter = 'none')}
                >Lucid</a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* The social footer belongs to the showcase alone: a diagram opened from
          /demo. A shared link or a signed-out owner is reading someone's work,
          not browsing a portfolio, and a footer there is an advert. */}
      {/* Delete confirmation. Delete is a SOFT delete now - the row is stamped
          deleted_at and sits in trash - so the modal says it is recoverable
          rather than final. It still names the diagram before removing it. */}
      {/* Screen takes damage. A red vignette pulses in from the edges the moment
          delete is armed, so the danger is felt before the wording is read -
          the same trick a shooter uses when you are about to go down. Sits
          under the dialog, over everything else, and never takes a click. */}
      {confirmDelete && <div className="sd-danger" aria-hidden="true" />}

      {confirmDelete && (
        <div onClick={() => setConfirmDelete(false)} style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.28)', backdropFilter: 'blur(6px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1200,
        }}>
          <div onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="sd-del-title" style={{
            background: '#ffffff', borderRadius: 16, padding: '26px 28px 22px', width: 440,
            boxShadow: '0 32px 80px rgba(0,0,0,0.20), 0 0 0 1px rgba(0,0,0,0.06)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 12 }}>
              <span style={{ width: 34, height: 34, borderRadius: 10, background: '#fef2f2', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                </svg>
              </span>
              <h2 id="sd-del-title" style={{ fontSize: 15, fontWeight: 700, color: '#1c1e21', margin: 0 }}>Delete this diagram?</h2>
            </div>
            <p style={{ fontSize: 13, color: '#65676b', lineHeight: 1.6, margin: '0 0 20px' }}>
              <b style={{ color: '#1c1e21' }}>{activeDiagram?.title || 'This diagram'}</b> will be moved to trash.
              It disappears from the gallery and from any shared link, but it is kept and can be restored.
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button onClick={() => setConfirmDelete(false)} style={{ padding: '9px 18px', border: '1px solid #e4e6e8', borderRadius: 10, background: '#f4f5f7', cursor: 'pointer', fontSize: 13, fontFamily: 'inherit', color: '#65676b', fontWeight: 600 }}>Cancel</button>
              <button onClick={() => { setConfirmDelete(false); onDeleteDiagram() }} autoFocus style={{ padding: '9px 20px', border: 'none', borderRadius: 10, background: '#dc2626', color: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 700, fontFamily: 'inherit' }}>Delete</button>
            </div>
          </div>
        </div>
      )}

      {isPublic && <Footer />}

      {/* Import Formats modal (shared) */}
      <ImportFormatsModal
        open={showDocs}
        onClose={() => setShowDocs(false)}
        copiedLabel={copiedLabel}
        onCopy={onCopyFormat}
      />

      <style>{`
        /* Touch devices fire mouseenter on tap but NEVER mouseleave, so every
           inline hover background in this toolbar stuck ON after one tap - Fit
           looked permanently active on an iPad. Where there is no real hover,
           ignore the inline background entirely and let the genuinely-toggled
           buttons say so with .is-on. */
        /* The title outranks the labels (see iconsOnly). */
        .sd-detail-header.sd-icons-only .sd-btn-label { display: none; }
        /* Paused: a plain solid line and no dot, the diagram is being read.
           Playing (or a capture stepping the frames): the dash marches and
           the dot travels. */
        .react-flow.sd-still .react-flow__edge.animated .react-flow__edge-path { stroke-dasharray: none !important; animation: none !important; }
        .react-flow.sd-still .sd-flow-dot { display: none; }
        /* The Start pill's connector is an edge too: solid and still with the rest. */
        .react-flow.sd-still .sd-marker-line { stroke-dasharray: none !important; animation: none !important; }
        @media (hover: none) {
          /* .sd-keep-bg: a fill that is state, not hover (passcode key, visibility, the picked level). */
          .sd-detail-header button:not(.sd-keep-bg) { background: transparent !important; }
          .sd-detail-header button.is-on { background: #f1f5f9 !important; }
        }
        /* Layout save indicator next to the title. */
        @keyframes sd-save-rot { to { transform: rotate(360deg); } }
        .sd-save-spin { animation: sd-save-rot 0.7s linear infinite; }
        @keyframes sd-save-pop { 0% { transform: scale(0); opacity: 0; } 60% { transform: scale(1.15); } 100% { transform: scale(1); opacity: 1; } }
        .sd-save-check { animation: sd-save-pop 0.28s ease-out; }
        /* Start/End connector arrow: same thickness + marching flow as edges. */
        @keyframes sd-marker-dash { to { stroke-dashoffset: -18; } }
        .sd-marker-line { stroke-dasharray: 5 4; animation: sd-marker-dash 0.5s linear infinite; }
        /* Phone: shrink the info card so it doesn't swallow the canvas, and cap
           its height with an internal scroll. */
        @media (max-width: 640px) {
          .sd-info-card { top: 10px !important; left: 10px !important; right: 10px !important; max-width: none !important; padding: 10px 12px !important; max-height: 34vh !important; overflow-y: auto !important; }
          .sd-info-badge { top: 10px !important; left: 10px !important; }
        }
        /* Edge label badge - shared layout; per-edge gradient comes from
           --c1/--c2 set inline. Appearance switches by wrapper mode class. */
        .sd-edge-badge {
          /* Padding and gap in em, so a bigger badge text gets roomier padding too. */
          position: absolute; display: flex; align-items: center; gap: 0.47em;
          padding: 0.35em 0.95em; border-radius: 999px;
          font-size: 8.5px; font-weight: 700; line-height: 1.35;
          letter-spacing: 0.01em; white-space: nowrap; pointer-events: none;
        }
        /* Only the owner's badges take pointer events - a read-only viewer must
           not be able to grab one, and leaving them inert keeps clicks falling
           through to the canvas as before. */
        /* A tag with a description shows the whole of it on hover, in the
           app only: the SVG has no hover. The tag takes pointer events so
           the hover lands; a visitor's other tags stay inert as before. */
        .sd-edge-badge[data-tip] { pointer-events: auto; }
        .sd-edge-badge[data-tip]::after {
          content: attr(data-tip); position: absolute; left: 50%; bottom: calc(100% + 8px);
          transform: translateX(-50%); width: max-content; max-width: 260px;
          padding: 8px 10px; border-radius: 8px; background: #1c1e21; color: #fff;
          font-size: 12px; font-weight: 400; line-height: 1.4; letter-spacing: 0; text-align: left;
          white-space: normal; text-shadow: none; box-shadow: 0 6px 20px rgba(0,0,0,0.18);
          opacity: 0; visibility: hidden; transition: opacity 0.12s; pointer-events: none; z-index: 30;
        }
        .sd-edge-badge[data-tip]:hover::after { opacity: 1; visibility: visible; }
        /* A card's optional tooltip (node.tooltip), the same dark tip above it. */
        .sd-card-tip[data-tip]::after {
          content: attr(data-tip); position: absolute; left: 50%; bottom: calc(100% + 10px);
          transform: translateX(-50%); width: max-content; max-width: 260px;
          padding: 8px 10px; border-radius: 8px; background: var(--tip-bg, #1c1e21); color: var(--tip-ink, #fff);
          font-size: 12px; font-weight: 400; line-height: 1.4; text-align: left; white-space: normal;
          box-shadow: 0 6px 20px rgba(0,0,0,0.18);
          opacity: 0; visibility: hidden; transition: opacity 0.12s; pointer-events: none; z-index: 30;
        }
        .sd-card-tip[data-tip]:hover::after { opacity: 1; visibility: visible; }
        .react-flow__node:has(.sd-card-tip:hover) { z-index: 1001 !important; }
        /* A pinned tooltip (node.pinTooltip): always shown, a red callout for an important date.  After the hover rule and 1 class stronger, so it always shows. */
        .sd-card-tip.sd-card-tip-pin[data-tip]::before { content: ''; position: absolute; left: 50%; bottom: calc(100% + 1px); transform: translateX(-50%); border: 7px solid transparent; border-bottom: 0; border-top-color: var(--tip-bg, #dc2626); z-index: 30; pointer-events: none; }
        .sd-card-tip.sd-card-tip-pin[data-tip]::after { opacity: 1; visibility: visible; background: var(--tip-bg, #dc2626); color: var(--tip-ink, #fff); font-size: 13px; font-weight: 700; line-height: 17px; text-align: center; max-width: 180px; padding: 6px 12px; border-radius: 6px; bottom: calc(100% + 8px); box-shadow: none; }
        .react-flow__node:has(.sd-card-tip-pin) { z-index: 1000; }
        /* The tag layer paints under the cards, so a hovered tag climbs over
           every card (a selected card sits at 1000) and its tip is never
           covered by the box next to it. */
        .sd-edge-badge[data-tip]:hover { z-index: 1001; }
        /* A reader moves nothing, so nothing offers the hand that says they can.
           The pointer stays the plain arrow over the canvas and over every card. */
        .sd-reading .react-flow__pane, .sd-reading .react-flow__node,
        .sd-reading .react-flow__pane.draggable { cursor: default; }
        /* Every tag is tappable: it opens its step panel, for a reader too. */
        .sd-edge-badge { pointer-events: auto; cursor: pointer; }
        .sd-edge-badge.is-movable { pointer-events: auto; cursor: grab; }
        .sd-edge-badge.is-movable:hover { filter: brightness(1.08); }
        .sd-edge-badge.is-dragging { cursor: grabbing; z-index: 20; filter: brightness(1.12); }
        /* Rewriting a badge in place: the input wears the badge, so the pill
           does not change size or colour while it is being typed into. */
        .sd-edge-badge-input {
          font: inherit; letter-spacing: inherit; color: inherit;
          background: transparent; border: none; outline: none; padding: 0;
          min-width: 32px; text-align: center; caret-color: currentColor;
        }
        /* 1) Silver fill + gradient border, dark text (default) */
        .sd-badge-silver .sd-edge-badge {
          color: #1e2733; border: 1.5px solid transparent;
          background:
            linear-gradient(#e9ebee, #e9ebee) padding-box,
            linear-gradient(90deg, var(--c1), var(--c2)) border-box;
        }
        /* 2) Colorized gradient fill, white text */
        .sd-badge-color .sd-edge-badge {
          color: #fff; border: none; text-shadow: 0 1px 2px rgba(0,0,0,0.5);
          background: linear-gradient(90deg, var(--c1), var(--c2));
        }
        /* 3) Dark badge, white text */
        .sd-badge-dark .sd-edge-badge {
          color: #fff; border: none; background: #1c1e21;
        }
        /* 4) Plain silver, black text */
        .sd-badge-plain .sd-edge-badge {
          color: #1e2733; border: 1.5px solid #c2c6cc; background: #e9ebee;
        }
        /* Phone: the toolbar must fit without scrolling sideways. Labels drop to
           icons, and the 3 actions with a gesture equivalent (Code, Fit,
           Arrange) drop out entirely - pinch and drag already cover fit and
           pan, and the panels are reachable once the canvas is open. */
        @media (max-width: 640px) {
          .sd-detail-header {
            /* Scroll rather than hide: on a very small phone the owner's bar is
               wider than the screen, and hiding the overflow put a real button
               out of reach with no sign it was there. */
            overflow-x: auto !important;
            /* The shorthand used to land here as 0 8px, which wiped the
               inline safe-area top: on a phone the title and the back button
               sat under the clock and the battery. Keep the inset. */
            padding: env(safe-area-inset-top) 8px 0 !important;
            gap: 2px !important;
          }
          .sd-detail-header .sd-btn-label { display: none; }
          .sd-detail-header .sd-hide-mobile { display: none !important; }
          /* The reading pill sits against the right edge, so its overflow all
             falls off that edge: on a phone it drops to icons and fits. */
          .sd-share-header .sd-btn-label { display: none; }
          .sd-share-header { padding: 0 10px !important; }
          /* Play and Arrange earn their place back on a phone. Fit does not:
             the canvas fits itself on open, a phone is read only until the
             pencil, and the owner wants the bar short. Delete gives up its
             seat too - a destructive tap is the last thing a crowded phone bar
             needs, and it is still there on a desktop.
             The visibility pill drops to its icon: the green globe and the amber
             lock still say which it is, and the label is in its aria-label. */
          .sd-detail-header .sd-hide-mobile.sd-show-mobile { display: flex !important; }
          .sd-detail-header .sd-vis-label { display: none; }
          .sd-detail-header .sd-visibility { padding: 0 8px !important; }
        }
        /* Landscape phone, and a tablet in Split View or Slide Over. The owner's
           full bar measures 1109px, so anything under that scrolled sideways -
           the 1 thing a toolbar must never do. Between the phone tier and that
           width, the 3 actions that have another way in drop out: Code (the
           share panel carries the same markup), Arrange (desktop tidy) and the
           badge-style cycle. The visibility pill keeps its globe and loses its
           word. What is
           left - Fit, Play, Steps, Notes, Share, Lock, Delete - fits on 1 row. */
        @media (min-width: 641px) and (max-width: 1120px) {
          .sd-detail-header .sd-hide-tablet { display: none !important; }
          .sd-detail-header .sd-vis-label { display: none; }
          .sd-detail-header .sd-visibility { padding: 0 8px !important; }
        }
        /* Narrower than that - a phone held sideways, or a third of an iPad -
           7 labelled buttons still do not fit, so they drop to their icons, the
           same trade the phone tier already makes. */
        @media (min-width: 641px) and (max-width: 880px) {
          .sd-detail-header .sd-btn-label { display: none; }
        }
        /* Phones held upright, a Pro Max included: even icon-only the owner's
           bar is wider than the room, so tighten rather than silently clip
           something off the right edge. */
        @media (max-width: 480px) {
          .sd-detail-header { padding: env(safe-area-inset-top) 6px 0 !important; gap: 0 !important; }
          .sd-detail-header button { padding: 0 6px !important; min-width: 34px !important; }
          .sd-detail-header .sd-divider-phone { margin: 0 2px !important; }
          /* Dividers separate groups that no longer exist once the labels and
             the 4 desktop-only actions are gone - left in, they stack into a
             row of stray bars. */
          .sd-detail-header .sd-divider { display: none; }
          .sd-detail-header .sd-divider-phone { display: block; height: 22px !important; margin: 0 4px !important; }
          /* Even icon-only, the bar ran 79px past an SE. The badge-style cycle
             and Arrange give up their seats: both are tidying, neither is the
             way to read a diagram, and both are back 1 breakpoint up. */
          .sd-detail-header .sd-hide-tablet { display: none !important; }
          .sd-detail-header .sd-show-mobile.sd-hide-tablet { display: none !important; }
          /* Phone targets, 25% up from the desktop sizes so they land under an
             index finger: the Back tile and the brand tile go 36 -> 45, and the
             toolbar actions 30 -> 38 inside their pill. With only 4 marks in the
             bar there is room, and the header is 54px so 45 still clears it. */
          .sd-detail-header button { padding: 0 10px !important; height: 38px !important; min-width: 38px !important; }
          .sd-detail-header > button[aria-label="Back to gallery"] { width: 45px !important; height: 45px !important; }
          .sd-detail-header .sd-brand-tile { width: 45px !important; height: 45px !important; }
          .sd-detail-header .sd-brand-tile img { width: 20px !important; height: 20px !important; }
          .sd-detail-header .sd-visibility { height: 32px !important; }
          /* The title has to yield, not push the buttons off-screen. */
          .sd-detail-title {
            min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
            font-size: 13px !important;
          }
        }

        /* Narrower than an SE2 (an SE1, or an iPad Slide Over pane): the 2 tiles
           at the start cost 90px between them and only 1 of them does anything.
           The brand logo steps aside - the title next to it already names the
           diagram, and the Back tile still has to be tappable. */
        @media (max-width: 374px) {
          .sd-detail-header .sd-brand-tile { display: none !important; }
        }

        /* Delete is armed: pulse the canvas red from the edges in. */
        @keyframes sd-danger-pulse {
          0%, 100% { opacity: 0.5; }
          50%      { opacity: 1; }
        }
        .sd-danger {
          position: fixed; inset: 0; pointer-events: none; z-index: 1150;
          box-shadow: inset 0 0 150px 45px rgba(220, 38, 38, 0.55),
                      inset 0 0 40px 6px rgba(185, 28, 28, 0.35);
          animation: sd-danger-pulse 1.05s ease-in-out infinite;
        }
        /* Anyone who asked for less motion still gets the red, just steady. */
        @media (prefers-reduced-motion: reduce) {
          .sd-danger { animation: none; opacity: 0.75; }
        }
        /* iOS zooms the whole page when a focused input is under 16px. Only a
           touch device pays that tax - a mouse keeps the note's own 10px, so
           the text does not change size the moment it is clicked. */
        @media (hover: none) and (pointer: coarse) { .sd-note-edit { font-size: 16px; } }
        /* The note's delete button shows on hover; touch has no hover, so it stays. */
        .sd-note-del { opacity: 0; transition: opacity 0.15s; }
        .sd-note-box:hover .sd-note-del, .sd-note-del:focus-visible { opacity: 1; }
        @media (hover: none) { .sd-note-del { opacity: 1; } }
        /* Step number, first thing in the badge - hidden until Steps is on. */
        /* The thin sliders of the Layout panel (owner 2026-10-13, like the Sequences app). */
        .sd-slim-range { -webkit-appearance: none; appearance: none; width: 100%; height: 2px; background: #e2e8f0; border-radius: 2px; outline: none; cursor: pointer; margin: 0; }
        .sd-slim-range::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: #3b82f6; border: none; }
        .sd-slim-range::-moz-range-thumb { width: 14px; height: 14px; border-radius: 50%; background: #3b82f6; border: none; }
        .sd-step-chip { display: none; }
        /* A line with no text has a tag only to hold its step number: with
           the Steps chips off there is nothing to show, so no empty pill. */
        .react-flow:not(.sd-steps-on) .sd-edge-badge.is-bare, .react-flow:not(.sd-steps-on) .sd-edge-lead.is-bare { display: none; }
        .sd-steps-on .sd-step-chip {
          display: inline-flex; align-items: center; justify-content: center;
          /* Deliberately smaller than the badge's text line, so the circle sits
             INSIDE the pill with clearance top and bottom instead of pressing
             against the border. */
          /* In em, so the chip grows with the badge text size (view_state.fonts.tag). */
          min-width: 1.5em; height: 1.5em; padding: 0 0.3em; border-radius: 999px;
          font-size: 0.94em; font-weight: 800; line-height: 1;
          background: #1c1e21; color: #fff; flex-shrink: 0;
        }
        /* On a dark badge a dark chip would vanish - flip it. */
        .sd-badge-dark .sd-step-chip, .sd-badge-color .sd-step-chip {
          background: #fff; color: #1c1e21;
        }
        /* On phones the fixed-width side panels would crush the canvas, so drop
           them to full-width bottom sheets over the canvas instead. */
        @media (max-width: 640px) {
          .sd-share-panel, .sd-history-panel {
            position: absolute !important; left: 0 !important; right: 0 !important;
            bottom: 0 !important; top: auto !important; width: 100% !important;
            max-height: 60vh; z-index: 20; border: none !important;
            box-shadow: 0 -10px 30px rgba(0,0,0,0.18);
          }
        }
      `}</style>
    </div>
  )
}
