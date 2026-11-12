import { createContext, useContext } from 'react'
import type { GlobalStyles } from '@/shared/style'
import type { BlockContext, Page, ReusableComponent } from '@/shared/types'

export type EditorEnv = {
  websiteId: string | null
  pages: Page[]
  reusables: ReusableComponent[]
  readOnly: boolean
  globalStyles?: Partial<GlobalStyles>
  /** Components collapsed to a slim bar on the canvas (editor-only, kept in this browser). */
  collapsed: Set<string>
  toggleCollapsed: (id: string, force?: boolean) => void
  /** Active drawing tool (Draw panel). */
  drawTool: BlockContext['drawTool']
  setDrawTool: (t: BlockContext['drawTool']) => void
}
export const EditorEnvContext = createContext<EditorEnv>({ websiteId: null, pages: [], reusables: [], readOnly: false, collapsed: new Set(), toggleCollapsed: () => {}, drawTool: null, setDrawTool: () => {} })
export const useEditorEnv = () => useContext(EditorEnvContext)
