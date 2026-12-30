import { describe, expect, it } from 'vitest';
import { multiplyAll, parseTransform, rotate, scale, translate } from './geometry';
import { decompose, readProps, writeProp } from './transform-props';

const box = { x: 10, y: 20, width: 40, height: 30 };
const close = (a: object, b: object) => {
  for (const [k, v] of Object.entries(b)) expect((a as Record<string, number>)[k]).toBeCloseTo(v as number, 6);
};

describe('transform props', () => {
  it('reads an untransformed element', () => {
    close(readProps(parseTransform(''), box), { x: 10, y: 20, width: 40, height: 30, scaleX: 100, scaleY: 100, rotation: 0 });
  });

  it('decomposes rotation, scale and mirroring', () => {
    close(decompose(multiplyAll(rotate(30), scale(2, -3))), { rotation: 30, scaleX: 2, scaleY: -3, shear: 0 });
    close(readProps(multiplyAll(translate(5, 5), scale(2)), box), { x: 25, y: 45, width: 80, height: 60, scaleX: 200 });
  });

  it('moves without touching the rest', () => {
    const m = writeProp(rotate(45), box, 'x', 100)!;
    close(readProps(m, box), { x: 100, rotation: 45 });
    expect(readProps(m, box).y).toBeCloseTo(readProps(rotate(45), box).y);
  });

  it('rotates around the center', () => {
    const m = writeProp(parseTransform(''), box, 'rotation', 90)!;
    const center = { x: 30, y: 35 };
    expect(m.a * center.x + m.c * center.y + m.e).toBeCloseTo(30);
    expect(m.b * center.x + m.d * center.y + m.f).toBeCloseTo(35);
    close(readProps(m, box), { rotation: 90, width: 40, height: 30 });
  });

  it('resizes and scales from the top-left corner', () => {
    const m = writeProp(rotate(20), box, 'width', 80)!;
    const before = readProps(rotate(20), box);
    close(readProps(m, box), { x: before.x, y: before.y, width: 80, scaleX: 200, rotation: 20 });
    close(readProps(writeProp(parseTransform(''), box, 'scaleY', 50)!, box), { y: 20, height: 15, scaleY: 50 });
  });

  it('keeps a mirror when the height changes', () => {
    const m = writeProp(scale(1, -1), box, 'height', 60)!;
    expect(readProps(m, box).scaleY).toBeCloseTo(-200);
  });

  it('refuses sizes it cannot apply', () => {
    expect(writeProp(parseTransform(''), { ...box, height: 0 }, 'height', 10)).toBeNull();
    expect(writeProp(parseTransform(''), box, 'scaleX', 0)).toBeNull();
  });
});
