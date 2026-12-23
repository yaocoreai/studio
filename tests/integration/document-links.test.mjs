import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveDocumentLink } from '../../packages/ui/resolve-document-link.ts'

test('Document paths use the source directory and preserve decoded anchors', () => {
  assert.deepEqual(resolveDocumentLink('doc.md','../next.md','/tmp/books'), {path:'/tmp/next.md',fragment:''})
  const resolve = (href) => resolveDocumentLink('a/Book.ai/sub/doc.md', href)
  assert.deepEqual(resolve('../A%20B.htm#caf%C3%A9-1'), {
    path: 'a/Book.ai/A B.htm',
    fragment: 'café-1',
  })
  assert.deepEqual(resolve('../../Book.ai2/index.mdx#part#2'), {
    path: 'a/Book.ai2/index.mdx',
    fragment: 'part#2',
  })
  assert.deepEqual(resolve('https://example.com/x'), { url: 'https://example.com/x' })
  for (const invalid of [
    '../../../../x',
    '%2fetc',
    '%2e%2e/../../../x',
    '//example.com',
    'a%5Cb',
    'a?x',
    'a#%',
    '%00',
    'a#%0a',
    './.studio/x',
    'javascript:alert(1)',
    'file:///tmp/x',
    'https://user:pass@example.com',
    'x'.repeat(2049),
    'a#' + 'x'.repeat(513),
  ])
    assert.equal(resolve(invalid), undefined, invalid)
})
