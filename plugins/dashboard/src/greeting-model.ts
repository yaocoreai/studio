const periods = [
  [300, 'Still up', 'night', 'Give your eyes a little rest.', 'Take a quiet moment for yourself.'],
  [540, 'Good morning', 'morning', 'Ease into the day.', 'Start with a sip of water.'],
  [
    690,
    'Good morning',
    'day',
    'Catch an idea in the morning light.',
    'What would you like to start with?',
  ],
  [840, 'Good afternoon', 'day', 'Make time for a good lunch.', 'Stretch and look out the window.'],
  [1080, 'Good afternoon', 'day', 'Take a little tea break.', 'Give your thoughts room to wander.'],
  [
    1320,
    'Good evening',
    'evening',
    'Keep a little time for yourself tonight.',
    'Gather your thoughts as the lights come on.',
  ],
  [
    1440,
    'Good night',
    'night',
    'It’s okay to call it a day.',
    'Save a little inspiration for tomorrow.',
  ],
] as const
export function nextGreetingDelay(now: Date) {
  const minute = now.getHours() * 60 + now.getMinutes()
  const [end] = periods.find(([end]) => end > minute)!
  const next = new Date(now)
  next.setHours(0, end, 0, 0)
  return next.getTime() - now.getTime()
}
export function dayNumber(now: Date) {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000
}
export function message(
  now: Date,
  config: Record<string, unknown>,
  back = false,
  label?: (key: string, fallback?: string) => string,
) {
  const t = label ?? ((key: string) => key)
  let locale = 'en'
  try {
    locale =
      Intl.getCanonicalLocales(String(config.language || 'en').replaceAll('_', '-'))[0] || 'en'
  } catch {
    // A third-party language identifier can be valid for Studio but unknown to Intl.
  }
  const day = dayNumber(now)
  const minutes = now.getHours() * 60 + now.getMinutes()
  const row = periods.find((p) => minutes < p[0])!
  const name = String(config.greetingName || '').trim()
  const md = now.toLocaleDateString('sv-SE').slice(-5)
  const date = now.toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' })
  const weekday = now.toLocaleDateString(locale, { weekday: 'long' })
  let greeting = t(row[1])
  const choices = [t(row[3]), t(row[4])]
  let line: string = choices[Math.abs(day) % choices.length]
  const week = now.getDay()
  if (week === 0 || week === 6) line = t('Enjoy a little time at your own pace.')
  if (week === 1) line = t('A fresh week, one small step at a time.')
  if (week === 5) line = t('What are you looking forward to this weekend?')
  if (back) greeting = t('Welcome back')
  if (md === '01-01') greeting = t('Happy New Year')
  if (md === config.greetingBirthday) {
    greeting = t('Happy birthday')
    line = t('Make a wish just for you.')
  }
  const vars: Record<string, string> = { date, weekday, name, greeting }
  const format = (value: unknown) =>
    String(value || '')
      .trim()
      .replace(/\{(name|date|weekday|greeting)\}/g, (_, key) => vars[key])
      .trim()
  const title = format(t(name ? '{greeting}, {name}!' : '{greeting}!'))
  return {
    date,
    weekday,
    art: row[2],
    title: (config.greetingMode === 'custom' && format(config.greetingTitle)) || title,
    line: (config.greetingLineMode === 'custom' && format(config.greetingLine)) || line,
  }
}
