import { describe, expect, it } from 'vitest';
import { resourceUrl } from '@/renderer/pages/ExampleCenter/useExampleCenter';
import type { Example } from '@/renderer/pages/ExampleCenter/types';
const item: Example = {
  id: '9eb6278e-62fb-44f4-981c-4c6bbb701151',
  resourceId: '9eb6278e-62fb-44f4-981c-4c6bbb701151',
  topicId: 'topic',
  title: 'Test',
  summary: '',
  introduction: '',
  format: 'web',
  publishedAt: '',
  publishedRevision: 1,
};
describe('example-center resource boundary', () => {
  it('uses only the configured platform path and published resource identity', () => {
    expect(resourceUrl('http://127.0.0.1:8080/platform', item, 'document')).toBe(
      'http://127.0.0.1:8080/platform/api/example-center/resources/9eb6278e-62fb-44f4-981c-4c6bbb701151/document'
    );
  });
  it.each(['file:///C:/secret', 'javascript:alert(1)', 'https://admin:secret@example.com'])(
    'rejects non-platform or credentialed URLs: %s',
    (source) => {
      expect(() => resourceUrl(source, item, 'media')).toThrow();
    }
  );
  it('rejects resource paths injected by a malformed catalog', () => {
    expect(() => resourceUrl('http://127.0.0.1:8080', { ...item, resourceId: '../../auth' }, 'media')).toThrow();
  });
});
