import { useId } from 'react'

export type FilterOption = readonly [value: string, label: string]

export function FilterSelect({ label, options, value, onChange }: {
  label: string
  options: readonly FilterOption[]
  value?: string
  onChange?: (value: string) => void
}) {
  const id = useId()
  return (
    <div className="grid min-w-0 gap-1.5 text-xs font-medium text-muted-foreground">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange?.(event.target.value)} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-ring sm:text-sm">
        {options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </div>
  )
}
