/**
 * Pathfinder: unite, subtract, intersect and exclude closed shapes, keeping
 * their curves (Paper.js does the geometry). Loaded on first use only.
 */
import paper from 'paper/dist/paper-core';
import type { Matrix } from './geometry';

export type BooleanOp = 'unite' | 'subtract' | 'intersect' | 'exclude';

/** One outline, its path data in its own units and the matrix into the result's space. */
export interface Piece {
  d: string;
  matrix: Matrix;
  evenOdd?: boolean;
}

/** An operand is one selected item: a shape, or a group whose pieces are united first. */
export type Operand = readonly Piece[];

let scope: paper.PaperScope | null = null;
function ensureScope(): paper.PaperScope {
  if (!scope) {
    // Items are made with insert: false: the project only holds the default style.
    scope = new paper.PaperScope();
    scope.project = new scope.Project(new scope.Size(1, 1));
  }
  scope.activate();
  return scope;
}

/** What Paper.js has at runtime but its typings leave out. */
type PathItem = paper.PathItem & {
  area: number;
  resolveCrossings(): PathItem;
  reorient(nonZero?: boolean, clockwise?: boolean): PathItem;
};

function toItem(s: paper.PaperScope, piece: Piece): PathItem | null {
  if (!piece.d) return null;
  const item = new s.CompoundPath({ pathData: piece.d, insert: false });
  const m = piece.matrix;
  item.transform(new s.Matrix(m.a, m.b, m.c, m.d, m.e, m.f));
  if (piece.evenOdd) item.fillRule = 'evenodd';
  // Evenodd and self-overlaps become plain nonzero outlines.
  return (item as unknown as PathItem).resolveCrossings().reorient(true, true) as PathItem;
}

function operandItem(s: paper.PaperScope, op: Operand): PathItem | null {
  let acc: PathItem | null = null;
  for (const piece of op) {
    const item = toItem(s, piece);
    if (!item) continue;
    acc = acc ? (acc.unite(item, { insert: false }) as PathItem) : item;
  }
  return acc;
}

const isEmpty = (item: PathItem | null) => !item || item.isEmpty() || item.bounds.width < 1e-6 || item.bounds.height < 1e-6;

/**
 * Combine operands, listed back to front. Subtract removes every other
 * operand from the back one. Returns the result's path data, or '' when
 * nothing is left.
 */
export function combine(op: BooleanOp, operands: readonly Operand[], precision = 3): string {
  const s = ensureScope();
  const items = operands.map((o) => operandItem(s, o)).filter((i): i is PathItem => !isEmpty(i));
  if (items.length < 2) return '';
  let result: PathItem | null;
  if (op === 'subtract') {
    const [base, ...rest] = items;
    let cut: PathItem | null = null;
    for (const r of rest) cut = cut ? (cut.unite(r, { insert: false }) as PathItem) : r;
    result = base!.subtract(cut!, { insert: false }) as PathItem;
  } else {
    result = items[0]!;
    for (const next of items.slice(1)) {
      result =
        op === 'unite'
          ? (result.unite(next, { insert: false }) as PathItem)
          : op === 'intersect'
            ? (result.intersect(next, { insert: false }) as PathItem)
            : (result.exclude(next, { insert: false }) as PathItem);
      if (isEmpty(result)) return '';
    }
  }
  if (isEmpty(result)) return '';
  // Outer outlines clockwise, holes the other way: draws right with the default nonzero rule.
  result = result!.reorient(true, true) as PathItem;
  return compact(result.pathData, precision);
}

/** Round numbers and drop the spaces SVG doesn't need. */
export function compact(d: string, precision = 3): string {
  const k = 10 ** precision;
  return d
    .replace(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi, (v) => String(Math.round(parseFloat(v) * k) / k).replace(/^(-?)0\./, '$1.'))
    .replace(/[\s,]+/g, ' ')
    .replace(/ -/g, '-')
    .replace(/([a-zA-Z]) /g, '$1')
    .replace(/ ([a-zA-Z])/g, '$1');
}
