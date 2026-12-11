// Rules for every video: what the owner wants an AI to remember from one video to the next
// ("captions always yellow", "never cut the breath before a sentence"). The other free AI editors
// the owner looked at (2026-12-08) all keep what they are told, in a "profile rule" or a preset
// folder; here a note was answered and then forgotten.
//
// A rule is one plain sentence. Rules belong to the EDITOR, not to a project (user/rules.json,
// like the saved styles and the templates), so a project file from someone else can never bring
// rules of its own: what an AI is told to "always" do only ever comes from this computer's owner.
// They reach an AI as text: in get_timeline and get_notes, and in the prompt of the helper the
// editor starts by itself. They do nothing without an AI.

export type Rule = {
  id: string
  text: string
  off?: boolean // kept in the list, not handed to the AI
  from?: 'note' | 'ai' // where it came from (missing = typed into the list)
  added?: string // the day it was written, yyyy-mm-dd
}

export const RULE_LETTERS = 300 // a rule is a sentence, not a page
export const RULE_COUNT = 60 // every rule is read by the AI every time: a long list costs the owner tokens

const tidy = (text: unknown): string =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, RULE_LETTERS)

// What the owner typed, as a rule's words (empty = nothing to keep).
export const ruleWords = tidy

// two rules are the same when they say the same thing, whatever the capitals and the last full stop
export const sameRule = (a: string, b: string): boolean => {
  const k = (t: string) => tidy(t).toLowerCase().replace(/[.!\s]+$/, '')
  return k(a) === k(b)
}

// A list read from the file (or handed over by an AI) made safe: real rules only, no doubles.
export function cleanRules(list: unknown): Rule[] {
  const out: Rule[] = []
  if (!Array.isArray(list)) return out
  for (const r of list as Partial<Rule>[]) {
    const text = tidy(r?.text)
    if (!text || out.some((x) => sameRule(x.text, text))) continue
    const rule: Rule = { id: typeof r.id === 'string' && r.id ? r.id : `rule_${out.length + 1}_${Math.random().toString(36).slice(2, 8)}`, text }
    if (r.off) rule.off = true
    if (r.from === 'note' || r.from === 'ai') rule.from = r.from
    if (typeof r.added === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.added)) rule.added = r.added
    out.push(rule)
    if (out.length >= RULE_COUNT) break
  }
  return out
}

// the rules an AI is handed: the ones that are switched on
export const activeRules = (rules: Rule[]): Rule[] => rules.filter((r) => !r.off)

// The words an AI reads. Empty when there is nothing to follow.
export function rulesText(rules: Rule[]): string {
  const on = activeRules(rules)
  if (!on.length) return ''
  return [
    `The owner's rules for every video (${on.length}). Follow them in everything you do here unless a note or the owner says otherwise for this video:`,
    ...on.map((r, i) => `  ${i + 1}. ${r.text}`)
  ].join('\n')
}
