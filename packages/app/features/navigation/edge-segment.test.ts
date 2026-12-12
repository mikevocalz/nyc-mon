import assert from 'node:assert/strict';
import test from 'node:test';
import { edgeSegment } from './edge-segment.ts';

const hinge = { orientation: 'horizontal', separating: true, x: 0, y: 400, width: 720, height: 20 } as const;

test('rail avoids tabletop hinge after header and bottom inset', () => {
  assert.deepEqual(edgeSegment([hinge], 640, 720, 80, 800), { start: 420, height: 380 });
  assert.deepEqual(edgeSegment([{ ...hinge, height: 0 }], 640, 720, 0, 800), { start: 400, height: 400 });
});

test('multiple folds are sorted, clipped and merged without counting off-column features', () => {
  const cuts = [hinge, { ...hinge, y: 120 }, { ...hinge, y: 118 }, { ...hinge, y: 500, width: 640 },
    { ...hinge, y: 580, separating: false }, { ...hinge, y: NaN }];
  assert.deepEqual(edgeSegment(cuts, 640, 720, 80, 800), { start: 420, height: 380 });
  assert.deepEqual(edgeSegment(cuts, 0, 288, 20, 800), { start: 520, height: 280 });
  assert.deepEqual(edgeSegment([hinge], 0, 288, 410, 800), { start: 420, height: 380 });
});
