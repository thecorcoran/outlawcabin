import * as THREE from 'three';

/**
 * A tiny modelling kit: stack coloured primitives, get one flat-shaded mesh back.
 * Everything on the board is built from these, so there are no image or model files to load.
 */
export class Geo {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  /** Run `fn` with everything it adds moved, turned and scaled. */
  at(x: number, y: number, z: number, fn: (g: Geo) => void, turn = 0, scale = 1): this {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)),
      new THREE.Vector3(scale, scale, scale),
    );
    this.stack.push(this.top().clone().multiply(m));
    fn(this);
    this.stack.pop();
    return this;
  }
  private top() { return this.stack[this.stack.length - 1]; }

  private add(src: THREE.BufferGeometry, color: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): this {
    const g = src.index ? src.toNonIndexed() : src;
    const m = this.top().clone().multiply(
      new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z),
    );
    g.applyMatrix4(m);
    g.computeVertexNormals();
    const c = new THREE.Color(color);
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(c.r, c.g, c.b);
    }
    return this;
  }
  /** Box standing on y. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: string, rx = 0, ry = 0, rz = 0): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, rx, ry, rz);
  }
  /** Cylinder or cone standing on y. */
  cyl(rTop: number, rBot: number, h: number, x: number, y: number, z: number, color: string, seg = 6, rx = 0, ry = 0, rz = 0): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBot, h, seg), color, x, y + h / 2, z, rx, ry, rz);
  }
  ball(rad: number, x: number, y: number, z: number, color: string, detail = 1): this {
    return this.add(new THREE.IcosahedronGeometry(rad, detail), color, x, y, z);
  }
  blob(rx: number, ry: number, rz: number, x: number, y: number, z: number, color: string): this {
    const g = new THREE.IcosahedronGeometry(1, 1);
    g.scale(rx, ry, rz);
    return this.add(g, color, x, y, z);
  }
  /** Gable roof, ridge along x. */
  roof(w: number, h: number, d: number, x: number, y: number, z: number, color: string): this {
    const a = w / 2, b = d / 2;
    const v = [
      [-a, 0, b], [a, 0, b], [a, h, 0], [-a, 0, b], [a, h, 0], [-a, h, 0],
      [a, 0, -b], [-a, 0, -b], [-a, h, 0], [a, 0, -b], [-a, h, 0], [a, h, 0],
      [a, 0, b], [a, 0, -b], [a, h, 0], [-a, 0, -b], [-a, 0, b], [-a, h, 0],
    ].flat();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    return this.add(g, color, x, y, z);
  }
  /** One flat triangle fan, for map tops. */
  quad(a: number[], b: number[], c: number[], d: number[], color: string): this {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    return this.add(g, color, 0, 0, 0);
  }
  get empty() { return this.pos.length === 0; }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

export function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return '#' + c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l * k))).getHexString();
}
