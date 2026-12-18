import {expect, it} from 'vitest'
import {averageLinkage} from './clustering'

it('clusters both axes by the original pair distances and sizes the branches by average linkage', () => {
  const values = [[0, 7, 1, 3], [7, 0, 8, 6], [1, 8, 0, 2], [3, 6, 2, 0]]
  const original = structuredClone(values)
  const tree = averageLinkage(values, 'hamming')
  expect(values).toEqual(original)
  expect(tree.order).toEqual([0, 2, 3, 1])
  expect(tree.levels).toEqual([0, 1, 1, 0, null, 1, 2.5, 2.5, 0, null, 2.5, 7, 7, 0, null])
  expect(tree.positions).toEqual([0, 0, 1, 1, null, .5, .5, 2, 2, null, 1.25, 1.25, 3, 3, null])
  const jaccard = values.map(row => row.map(d => 1 - d / 8))
  expect(averageLinkage(jaccard, 'jaccard')).toEqual({...tree, height: 7 / 8,
    levels: tree.levels.map(d => d === null ? d : d / 8)})
})

it('allows independent branches to merge at different heights and resolves ties deterministically', () => {
  const values = [[0, 9, 8, 3], [9, 0, 1, 6], [8, 1, 0, 7], [3, 6, 7, 0]]
  const tree = averageLinkage(values, 'hamming')
  expect(tree.order).toEqual([0, 3, 1, 2])
  expect(tree.height).toBe(7.5)
  const identical = Array.from({length: 80}, () => new Array(80).fill(1))
  expect(averageLinkage(identical, 'jaccard')).toMatchObject({height: 0, order: identical.map((_, i) => i)})
  expect(averageLinkage([[0]], 'hamming')).toEqual({order: [0], height: 0, positions: [], levels: []})
})

it('rejects invalid scores, diagonal and asymmetric input rather than clustering an arbitrary triangle', () => {
  expect(() => averageLinkage([[0, 1], [2, 0]], 'hamming')).toThrow(/symmetric/)
  expect(() => averageLinkage([[1, 2], [2, 1]], 'jaccard')).toThrow(/scores/)
  expect(() => averageLinkage([[1, -1], [-1, 1]], 'jaccard')).toThrow(/scores/)
  expect(() => averageLinkage([[0, NaN], [NaN, 0]], 'hamming')).toThrow(/scores/)
  expect(() => averageLinkage([[1, 0], [0, 1]], 'hamming')).toThrow(/diagonal/)
})
