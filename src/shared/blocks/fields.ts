import type { CustomFieldRender, Field } from '@puckeditor/core'

/**
 * Custom field kinds. The block config is shared between the editor and the publisher;
 * only the editor supplies UI renderers for these kinds. In the Worker they render nothing.
 */
export type CustomFieldKind = 'style' | 'asset' | 'color' | 'link' | 'icon' | 'reusable'
export type FieldRenderers = Partial<Record<CustomFieldKind, CustomFieldRender<any>>> & {
  /** Editor-only extras merged into every rich-text field (TipTap extensions, inline toolbar). */
  richtext?: Record<string, unknown>
}

export function makeFields(renderers: FieldRenderers = {}) {
  const custom = (kind: CustomFieldKind, label: string, metadata: Record<string, unknown> = {}): Field => ({
    type: 'custom',
    label,
    metadata: { kind, ...metadata },
    render: renderers[kind] ?? (() => null as any),
  })
  return {
    style: (label = 'Style', metadata: Record<string, unknown> = {}) => custom('style', label, metadata),
    asset: (label = 'Image', accept: 'image' | 'video' | 'any' = 'image') => custom('asset', label, { accept }),
    color: (label = 'Color') => custom('color', label),
    link: (label = 'Link') => custom('link', label),
    icon: (label = 'Icon') => custom('icon', label),
    reusable: (label = 'Reusable component') => custom('reusable', label),
    text: (label: string, inline = false): Field => ({ type: 'text', label, contentEditable: inline }),
    textarea: (label: string, inline = false): Field => ({ type: 'textarea', label, contentEditable: inline }),
    number: (label: string, min?: number, max?: number, step?: number): Field => ({ type: 'number', label, min, max, step }),
    select: (label: string, options: [string, string][]): Field => ({
      type: 'select',
      label,
      options: options.map(([value, l]) => ({ value, label: l })),
    }),
    radio: (label: string, options: [string | boolean, string][]): Field => ({
      type: 'radio',
      label,
      options: options.map(([value, l]) => ({ value, label: l })),
    }),
    bool: (label: string): Field => ({
      type: 'radio',
      label,
      options: [
        { value: true, label: 'Yes' },
        { value: false, label: 'No' },
      ],
    }),
    /**
     * Rich text edited in place on the canvas. `line` limits it to inline formatting (for headings,
     * buttons and short labels): no lists, headings, quotes or code blocks.
     */
    rich: (label: string, kind: 'block' | 'line' = 'block'): Field =>
      ({
        type: 'richtext',
        label,
        contentEditable: true,
        ...(kind === 'line' ? { options: { heading: false, bulletList: false, orderedList: false, listItem: false, blockquote: false, codeBlock: false, horizontalRule: false, code: false, listKeymap: false } } : { options: { heading: { levels: [2, 3, 4] } } }),
        ...renderers.richtext,
      }) as Field,
    slot: (): Field => ({ type: 'slot' }),
  }
}
export type FieldFactory = ReturnType<typeof makeFields>
