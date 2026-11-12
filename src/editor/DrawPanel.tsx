/* eslint-disable @typescript-eslint/no-explicit-any */
import { createUsePuck, useGetPuck } from '@puckeditor/core'
import { Brush, Eraser, Highlighter, PenLine, Plus, Trash2, Undo2 } from 'lucide-react'
import { useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { PuckItem } from '@/shared/render'
import type { BlockContext } from '@/shared/types'
import { useEditorEnv } from './context'
import { PALETTE } from './elements-data'
import { addComponent } from './inserts'

const usePuck = createUsePuck()
type Tool = NonNullable<BlockContext['drawTool']>

const TOOLS: [Tool['tool'], string, typeof PenLine, string][] = [
  ['pen', 'Pen', PenLine, 'Thin, precise line'],
  ['marker', 'Marker', Brush, 'Bold line'],
  ['highlighter', 'Highlighter', Highlighter, 'Wide, see-through stroke'],
  ['eraser', 'Eraser', Eraser, 'Click or drag over strokes to remove them'],
]

export function DrawPanel() {
  const { drawTool, setDrawTool, readOnly } = useEditorEnv()
  const getPuck = useGetPuck()
  const selected = usePuck((s) => s.selectedItem) as PuckItem | null
  const dispatch = usePuck((s) => s.dispatch)
  const getSelectorForId = usePuck((s) => s.getSelectorForId)
  const tool: Tool = drawTool || { tool: 'pen', color: '#111827', size: 4 }
  // The tool is live only while this panel is open.
  useEffect(() => {
    if (!readOnly) setDrawTool(tool)
    return () => setDrawTool(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const set = (patch: Partial<Tool>) => setDrawTool({ ...tool, ...patch })
  const drawing = selected?.type === 'Drawing' ? selected : null
  const patchDrawing = (strokes: unknown[]) => {
    if (!drawing) return
    const sel = getSelectorForId(drawing.props.id)
    if (sel) dispatch({ type: 'replace', destinationIndex: sel.index, destinationZone: sel.zone, data: { ...drawing, props: { ...drawing.props, strokes } } as any })
  }
  if (readOnly) return <p className="p-4 text-[12px] text-muted">You have view-only access.</p>
  return (
    <div className="flex flex-col gap-4 p-3 text-[12px]">
      <Button size="sm" variant="secondary" onClick={() => addComponent(getPuck as any, 'Drawing', {})}>
        <Plus /> Add drawing area
      </Button>
      <div>
        <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-subtle">Tool</div>
        <div className="grid grid-cols-2 gap-1.5">
          {TOOLS.map(([k, label, Icon, hint]) => (
            <button key={k} type="button" title={hint} onClick={() => set({ tool: k })} className={cn('flex items-center gap-2 rounded-md border px-2 py-2 cursor-pointer', tool.tool === k ? 'border-primary bg-primary/15 text-foreground' : 'border-border text-muted hover:text-foreground')}>
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </div>
      </div>
      {tool.tool !== 'eraser' && (
        <>
          <div>
            <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-subtle">Color</div>
            <div className="flex flex-wrap gap-1.5">
              {PALETTE.map((c) => (
                <button key={c} type="button" aria-label={c} onClick={() => set({ color: c })} className={cn('h-6 w-6 rounded-full border cursor-pointer', tool.color === c ? 'ring-2 ring-primary ring-offset-2 ring-offset-panel' : 'border-border')} style={{ background: c }} />
              ))}
              <label className="relative h-6 w-6 overflow-hidden rounded-full border border-border cursor-pointer" title="Custom color" style={{ background: 'conic-gradient(red,yellow,lime,cyan,blue,magenta,red)' }}>
                <input type="color" value={tool.color} onChange={(e) => set({ color: e.target.value })} className="absolute inset-0 opacity-0 cursor-pointer" />
              </label>
            </div>
          </div>
          <label className="block">
            <div className="mb-1.5 flex justify-between text-[11px] font-medium uppercase tracking-wide text-subtle">
              Size <span className="normal-case text-muted">{tool.size}px</span>
            </div>
            <input type="range" min={1} max={24} value={tool.size} onChange={(e) => set({ size: Number(e.target.value) })} className="w-full accent-[#8b5cf6]" />
          </label>
        </>
      )}
      <p className="rounded-lg border border-border p-2.5 text-[11px] leading-relaxed text-muted">
        Draw inside any <b className="text-foreground">Drawing</b> block on the page while this panel is open. Drawings scale with the page and work on phones too. Close the panel to select and move things again.
      </p>
      {drawing && (
        <div className="flex gap-1.5">
          <Button size="xs" variant="outline" disabled={!drawing.props.strokes?.length} onClick={() => patchDrawing((drawing.props.strokes || []).slice(0, -1))}>
            <Undo2 /> Undo stroke
          </Button>
          <Button size="xs" variant="ghost" className="text-danger" disabled={!drawing.props.strokes?.length} onClick={() => patchDrawing([])}>
            <Trash2 /> Clear drawing
          </Button>
        </div>
      )}
    </div>
  )
}
