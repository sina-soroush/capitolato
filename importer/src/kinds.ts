export type Kind =
  'development' | 'support' | 'consulting' | 'software' | 'systems' | 'data' | 'services'

// The EU's own names for these codes are long and overlap, so they are grouped by what a
// software company would actually do.
const KINDS: Record<string, Kind> = {
  48: 'software',
  488: 'systems',
  72: 'services',
  721: 'consulting',
  722: 'development',
  7222: 'consulting',
  7225: 'support',
  72261: 'support',
  72267: 'support',
  723: 'data',
  724: 'systems',
  725: 'support',
  726: 'support',
  727: 'systems',
  728: 'consulting',
  729: 'systems',
}

/** The kind of the first code we know. The longest matching prefix wins. */
export function kindOf(cpvCodes: string[]): Kind {
  for (const code of cpvCodes) {
    for (let length = 5; length >= 2; length--) {
      const kind = KINDS[code.slice(0, length)]
      if (kind) return kind
    }
  }
  return 'services'
}
