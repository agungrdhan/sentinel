import { describe, expect, test } from 'vitest';
import { classifyParts, type PartCandidate } from './parts';

/**
 * AGU-39: the Select step's Recognized/Disengaged split. After the user
 * picks a frame, its parts are classified against the design system:
 * recognized = instance attributable to the DS; everything else is
 * disengaged with a reason the UI can explain.
 */

const instance = (overrides: Partial<PartCandidate>): PartCandidate => ({
  nodeId: '1:1',
  nodeName: 'Part',
  isInstance: true,
  key: 'k-button',
  componentName: 'DS/Button/Primary',
  remote: true,
  ...overrides
});

describe('classifyParts (AGU-39)', () => {
  test('with a catalog, recognizes only instances whose component key is published', () => {
    const candidates: PartCandidate[] = [
      instance({ nodeId: '1:1', nodeName: 'Button', key: 'k-button' }),
      instance({ nodeId: '1:2', nodeName: 'OtherLib', key: 'k-foreign', componentName: 'Other/Card' })
    ];
    const result = classifyParts(candidates, new Set(['k-button']), true);

    expect(result.recognized).toEqual([
      { nodeId: '1:1', nodeName: 'Button', assetName: 'DS/Button/Primary', reason: 'ds-match' }
    ]);
    expect(result.disengaged).toEqual([
      { nodeId: '1:2', nodeName: 'OtherLib', assetName: 'Other/Card', reason: 'foreign-library' }
    ]);
  });

  test('without a catalog, any remote instance counts as recognized (usage detection)', () => {
    const result = classifyParts([instance({ key: 'k-anything' })], new Set(), false);
    expect(result.recognized).toHaveLength(1);
    expect(result.recognized[0].reason).toBe('ds-match');
    expect(result.disengaged).toHaveLength(0);
  });

  test('local component instances are disengaged as local-component', () => {
    const result = classifyParts(
      [instance({ remote: false, componentName: 'Local/Chip' })],
      new Set(['k-button']),
      true
    );
    expect(result.recognized).toHaveLength(0);
    expect(result.disengaged).toEqual([
      { nodeId: '1:1', nodeName: 'Part', assetName: 'Local/Chip', reason: 'local-component' }
    ]);
  });

  test('plain layers with no component are disengaged as unbound', () => {
    const plain: PartCandidate = {
      nodeId: '2:1',
      nodeName: 'Hand-drawn header',
      isInstance: false,
      key: null,
      componentName: null,
      remote: false
    };
    const result = classifyParts([plain], new Set(['k-button']), true);
    expect(result.disengaged).toEqual([
      { nodeId: '2:1', nodeName: 'Hand-drawn header', assetName: null, reason: 'unbound' }
    ]);
  });

  test('a remote instance with a missing key cannot be verified and is disengaged', () => {
    const result = classifyParts([instance({ key: null })], new Set(['k-button']), true);
    expect(result.recognized).toHaveLength(0);
    expect(result.disengaged[0].reason).toBe('foreign-library');
  });

  test('preserves candidate order within each bucket', () => {
    const candidates = [
      instance({ nodeId: '1:1', key: 'k-a', componentName: 'A' }),
      instance({ nodeId: '1:2', key: 'k-miss', componentName: 'M' }),
      instance({ nodeId: '1:3', key: 'k-b', componentName: 'B' })
    ];
    const result = classifyParts(candidates, new Set(['k-a', 'k-b']), true);
    expect(result.recognized.map((p) => p.nodeId)).toEqual(['1:1', '1:3']);
    expect(result.disengaged.map((p) => p.nodeId)).toEqual(['1:2']);
  });
});
