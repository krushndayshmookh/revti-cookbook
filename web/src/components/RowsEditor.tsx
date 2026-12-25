import { ArrowDownIcon, ArrowUpIcon, HeadingIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { newRow, type Row } from '@/lib/rows'

type Props = {
  rows: Row[]
  onChange: (rows: Row[]) => void
  /** Singular noun for buttons and screen readers: "ingredient" or "step". */
  noun: string
  numbered?: boolean
  placeholder: string
  headingPlaceholder: string
}

/** A list the cook can grow, shrink and reorder with large buttons; headings split it into sections. */
export function RowsEditor({ rows, onChange, noun, numbered = false, placeholder, headingPlaceholder }: Props) {
  const fields = useRef(new Map<string, HTMLElement>())
  const focusNext = useRef<string | null>(null)
  // The row being written in shows its "move" buttons; the others stay quiet and wide.
  const [active, setActive] = useState<string | null>(null)

  useEffect(() => {
    if (!focusNext.current) return
    fields.current.get(focusNext.current)?.focus()
    focusNext.current = null
  }, [rows])

  const setRef = (key: string) => (el: HTMLElement | null) => {
    if (el) fields.current.set(key, el)
    else fields.current.delete(key)
  }

  const add = (kind: Row['kind']) => {
    const row = newRow(kind)
    focusNext.current = row.key
    onChange([...rows, row])
  }

  const move = (index: number, by: -1 | 1) => {
    const next = [...rows]
    const [row] = next.splice(index, 1)
    next.splice(index + by, 0, row)
    onChange(next)
  }

  // Pressing Enter (or pasting several lines) turns each line into its own row.
  const edit = (index: number, value: string) => {
    if (!value.includes('\n')) {
      onChange(rows.map((r, i) => (i === index ? { ...r, text: value } : r)))
      return
    }
    const lines = value.split(/\r?\n/)
    const endsWithBreak = lines[lines.length - 1].trim() === ''
    const texts = lines.map((l) => l.replace(/^\s*(?:[*•-]|\d+[.)])\s+/, '').trim()).filter(Boolean)
    const made = texts.slice(1).map((t) => newRow('item', t))
    if (endsWithBreak || texts.length === 0) made.push(newRow('item'))
    const next = [...rows]
    next.splice(index, 1, { ...rows[index], text: texts[0] ?? '' }, ...made)
    if (made.length) focusNext.current = made[made.length - 1].key
    onChange(next)
  }

  let number = 0
  return (
    <div className="flex flex-col gap-3">
      {rows.length === 0 && <p className="text-muted-foreground">Nothing here yet. Use the button below to add the first {noun}.</p>}
      <ul className="flex flex-col gap-2.5">
        {rows.map((row, index) => {
          const isHeading = row.kind === 'heading'
          if (isHeading) number = 0
          else number += 1
          const name = isHeading ? 'section name' : numbered ? `${noun} ${number}` : `${noun}`
          return (
            <li key={row.key} className={isHeading ? 'mt-2 first:mt-0' : undefined}>
              <div className="flex items-start gap-1.5">
                {numbered && !isHeading && (
                  <span aria-hidden className="flex h-12 w-6 shrink-0 items-center justify-center font-heading text-lg font-semibold text-primary">
                    {number}
                  </span>
                )}
                {isHeading ? (
                  <Input
                    ref={setRef(row.key)}
                    value={row.text}
                    onChange={(e) => edit(index, e.target.value)}
                    onFocus={() => setActive(row.key)}
                    placeholder={headingPlaceholder}
                    aria-label="Section name"
                    maxLength={120}
                    enterKeyHint="done"
                    className="border-primary/50 bg-accent/60 font-semibold"
                  />
                ) : (
                  <Textarea
                    ref={setRef(row.key)}
                    rows={numbered ? 2 : 1}
                    value={row.text}
                    onChange={(e) => edit(index, e.target.value)}
                    onFocus={() => setActive(row.key)}
                    placeholder={index === 0 || rows[index - 1]?.kind === 'heading' ? placeholder : undefined}
                    aria-label={numbered ? `Step ${number}` : `Ingredient ${number}`}
                    maxLength={1000}
                    enterKeyHint="next"
                  />
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  aria-label={`Remove ${name}`}
                  onClick={() => onChange(rows.filter((_, i) => i !== index))}
                >
                  <Trash2Icon />
                </Button>
              </div>
              {active === row.key && rows.length > 1 && (
                <div className={`mt-1.5 flex gap-2 ${numbered && !isHeading ? 'pl-[1.875rem]' : ''}`}>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={index === 0}
                    aria-label={`Move ${name} up`}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUpIcon data-icon="inline-start" />
                    Move up
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={index === rows.length - 1}
                    aria-label={`Move ${name} down`}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDownIcon data-icon="inline-start" />
                    Move down
                  </Button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => add('item')}>
          <PlusIcon data-icon="inline-start" />
          Add {noun}
        </Button>
        <Button type="button" variant="ghost" className="text-muted-foreground" onClick={() => add('heading')}>
          <HeadingIcon data-icon="inline-start" />
          Add section name
        </Button>
      </div>
    </div>
  )
}
