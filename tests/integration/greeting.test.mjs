import { languagePack } from '../fixtures/language-pack.mjs'
const chinese = languagePack('zh-CN').messages
import test from 'node:test'
import assert from 'node:assert/strict'
import { message, dayNumber, nextGreetingDelay } from '../../plugins/dashboard/src/greeting-model.ts'

test('greeting follows local time without an empty name separator', () => {
  for (const [h, m, title] of [
    [0, 0, 'Still up'],
    [5, 0, 'Good morning'],
    [9, 0, 'Good morning'],
    [11, 29, 'Good morning'],
    [11, 30, 'Good afternoon'],
    [14, 0, 'Good afternoon'],
    [18, 0, 'Good evening'],
    [22, 0, 'Good night'],
  ]) {
    assert.equal(message(new Date(2028, 1, 29, h, m), { language: 'en' }).title, title + '!')
  }
})
test('personalization, holidays, welcome back and literal substitutions', () => {
  const noon = new Date(2028, 1, 29, 12)
  const config = { language: 'en', greetingName: 'Jo', greetingBirthday: '02-29' }
  assert.equal(message(noon, config, true).title, 'Happy birthday, Jo!')
  assert.equal(message(noon, { language: 'en' }, true).title, 'Welcome back!')
  assert.equal(message(noon, {}, true).title, 'Welcome back!')
  assert.equal(message(new Date(2028, 0, 1), { language: 'en' }).title, 'Happy New Year!')
  const m = message(noon, {
    ...config,
    greetingMode: 'custom',
    greetingTitle: '{greeting} {name}',
    greetingLineMode: 'custom',
    greetingLine: '{date} {weekday}',
  })
  assert.equal(m.title, 'Happy birthday Jo')
  assert.equal(m.line, m.date + ' ' + m.weekday)
  assert.equal(dayNumber(new Date(2028, 2, 1)) - dayNumber(noon), 1)
})

test('Translated greetings use the language pack for punctuation and word order', () => {
  const result = message(
    new Date(2028, 1, 29, 9),
    { language: 'zh-CN', greetingName: 'Jo' },
    false,
    (key) => chinese[key] ?? key,
  )
  assert.equal(
    result.title,
    chinese['{greeting}, {name}!']
      .replace('{greeting}', chinese['Good morning'])
      .replace('{name}', 'Jo'),
  )
})

test('greeting wakes at local period boundaries and midnight', () => {
  assert.equal(nextGreetingDelay(new Date(2026, 1, 2, 4, 59, 59, 900)), 100)
  assert.equal(nextGreetingDelay(new Date(2026, 1, 2, 9)), 150 * 60000)
  assert.equal(nextGreetingDelay(new Date(2026, 1, 2, 23, 59)), 60000)
})
