import { describe, expect, it } from 'vitest';
import { compileMathExpr } from '../../../packages/interactive-answers/src/vendor/math/safe-math';
import { evaluateComputed, resolveComputedSpec } from '../../../packages/interactive-answers/src/vendor/math/computed';
import type { GenuiSpec } from '../../../packages/interactive-answers/src/vendor/spec';
import { initialInteractionState } from '../../../packages/interactive-answers/src/initialState';
describe('pinned upstream offline calculations', () => {
  const defaultsSpec: GenuiSpec = {
    items: [
      { type: 'input', id: 'price', inputType: 'number', value: '120' },
      { type: 'slider', id: 'count', min: 1, max: 10, value: 2 },
      { type: 'select', id: 'sort', options: ['名称', '金额'], selected: 1 },
    ],
  };
  it('includes unchanged visible defaults in sorting and submission state', () => {
    expect(initialInteractionState(defaultsSpec).fields).toEqual({ price: '120', count: '2', sort: '金额' });
  });
  it('does not replace restored values, including explicitly cleared inputs', () => {
    expect(initialInteractionState(defaultsSpec, { fields: { price: '', count: '3' } }).fields).toEqual({
      price: '',
      count: '3',
      sort: '金额',
    });
  });
  it('recomputes numeric fields without any model or network call', () => {
    const spec: GenuiSpec = {
      computed: [{ id: 'total', expr: 'price * count' }],
      items: [
        { type: 'input', id: 'price', inputType: 'number', value: '10' },
        { type: 'slider', id: 'count', min: 1, max: 10, value: 2 },
        { type: 'stat', label: 'Total', value: '{{total}}' },
      ],
    };
    const resolved = resolveComputedSpec(spec, evaluateComputed(spec, { price: '12', count: '3' }));
    expect(resolved.items[2]).toMatchObject({ type: 'stat', value: '36' });
  });
  it('does not compile JavaScript, member access or function constructors', () => {
    for (const expression of [
      'fetch("https://example.com")',
      'globalThis.process',
      'constructor.constructor("return 1")()',
      '(()=>42)()',
    ])
      expect(compileMathExpr(expression, { allowImplicitVariables: false })).toBeNull();
  });
});
