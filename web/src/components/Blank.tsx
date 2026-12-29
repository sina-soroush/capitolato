type Option<T extends string> = { value: T; text: string }

type Props<T extends string> = {
  label: string
  value: T
  options: Option<T>[]
  onChange: (value: T) => void
}

/** One choice inside a sentence. */
export default function Blank<T extends string>({ label, value, options, onChange }: Props<T>) {
  const chosen = options.find((option) => option.value === value) ?? options[0]
  return (
    <span className="blank">
      <span aria-hidden="true">
        {chosen.text}
        <svg viewBox="0 0 10 6" className="ml-[0.25em] inline w-[0.42em] align-middle">
          <path d="m1 1 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      </span>
      <select
        aria-label={label}
        value={chosen.value}
        onChange={(event) => onChange(event.target.value as T)}
        className="absolute inset-0 size-full cursor-pointer appearance-none text-base opacity-0"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} className="bg-paper text-ink">
            {option.text}
          </option>
        ))}
      </select>
    </span>
  )
}
