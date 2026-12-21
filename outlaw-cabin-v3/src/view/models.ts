import { TRIBES } from '../engine/data';
import type { Building, City, Resource, Role, TribeId } from '../engine/types';
import { Geo, shade } from './geo';

/* Units face +z and stand on y = 0. A tile is 1 x 1. */

const SKIN = '#f0c39b';
const WOOD = '#8a5a34';
const BARK = '#5e3d25';
const STEEL = '#aab6bf';
const DARK = '#2b2f36';

interface Look { coat: string; legs: string; skin?: string; wide?: number; }
function person(g: Geo, o: Look): void {
  const w = o.wide ?? 1;
  g.box(0.09, 0.13, 0.11, -0.07 * w, 0, 0, o.legs).box(0.09, 0.13, 0.11, 0.07 * w, 0, 0, o.legs);
  g.box(0.27 * w, 0.22, 0.18 * w, 0, 0.12, 0, o.coat);
  g.box(0.07, 0.17, 0.1, -0.17 * w, 0.15, 0.01, shade(o.coat, 0.82)).box(0.07, 0.17, 0.1, 0.17 * w, 0.15, 0.01, shade(o.coat, 0.82));
  g.box(0.22, 0.19, 0.2, 0, 0.35, 0, o.skin ?? SKIN);
  g.box(0.03, 0.04, 0.02, -0.05, 0.43, 0.1, DARK).box(0.03, 0.04, 0.02, 0.05, 0.43, 0.1, DARK);
}
const beard = (g: Geo, c: string) => g.box(0.2, 0.09, 0.05, 0, 0.33, 0.1, c).box(0.12, 0.05, 0.05, 0, 0.29, 0.11, c);
const beanie = (g: Geo, c: string) => g.box(0.24, 0.05, 0.22, 0, 0.5, 0, shade(c, 0.8)).box(0.2, 0.08, 0.18, 0, 0.55, 0, c).ball(0.035, 0, 0.65, 0, '#fff4e0', 0);
const brim = (g: Geo, c: string, r = 0.2) => g.cyl(r, r, 0.025, 0, 0.53, 0, c, 10).cyl(0.09, 0.12, 0.11, 0, 0.55, 0, c, 8);
const rifle = (g: Geo) => g.box(0.04, 0.04, 0.42, 0.17, 0.26, 0.16, DARK).box(0.045, 0.08, 0.16, 0.17, 0.22, -0.02, WOOD);

interface Beast { fur: string; dark: string; snout: string; len: number; high: number; wide: number; leg: number; ears?: 'round' | 'point'; tail?: number; hump?: boolean; }
function beast(g: Geo, o: Beast): void {
  const { len: L, high: H, wide: W, leg } = o;
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(W * 0.34, leg + 0.03, W * 0.36, x * W * 0.32, 0, z * L * 0.34, o.dark);
  g.box(W, H, L, 0, leg, 0, o.fur);
  if (o.hump) g.box(W * 0.8, H * 0.28, L * 0.4, 0, leg + H, L * 0.14, shade(o.fur, 1.12));
  const hz = L / 2 + W * 0.22, hy = leg + H * 0.55, hs = W * 0.78;
  g.box(hs, hs * 0.85, hs * 0.8, 0, hy, hz, shade(o.fur, 1.08));
  g.box(hs * 0.5, hs * 0.4, hs * 0.42, 0, hy + 0.01, hz + hs * 0.55, o.snout);
  g.box(hs * 0.22, hs * 0.16, 0.03, 0, hy + hs * 0.3, hz + hs * 0.77, DARK);
  for (const x of [-1, 1]) {
    g.box(0.03, 0.035, 0.02, x * hs * 0.27, hy + hs * 0.48, hz + hs * 0.41, DARK);
    if (o.ears === 'point') g.cyl(0, 0.05, 0.11, x * hs * 0.33, hy + hs * 0.82, hz - hs * 0.1, o.dark, 4);
    else g.box(0.07, 0.07, 0.04, x * hs * 0.4, hy + hs * 0.76, hz - hs * 0.15, o.dark);
  }
  if (o.tail) g.box(0.06, 0.06, o.tail, 0, leg + H * 0.65, -L / 2 - o.tail / 2, o.dark, 0.5);
}

const FAMILY: Record<Role, (g: Geo, c: string) => void> = {
  grunt(g, c) {
    person(g, { coat: c, legs: '#3f5673' }); beanie(g, '#c23b2e'); beard(g, '#6b3f22');
    g.box(0.035, 0.36, 0.035, 0.2, 0.1, 0.1, WOOD).box(0.03, 0.09, 0.13, 0.2, 0.4, 0.13, STEEL);
  },
  scout(g, c) {
    beast(g, { fur: '#e8e2d6', dark: '#6e6a66', snout: '#ffffff', len: 0.42, high: 0.19, wide: 0.22, leg: 0.15, ears: 'point', tail: 0.2 });
    g.box(0.24, 0.06, 0.1, 0, 0.24, 0.16, c).box(0.08, 0.09, 0.03, 0, 0.17, 0.22, c);
  },
  guard(g, c) {
    person(g, { coat: shade(c, 0.85), legs: '#3f5673', wide: 1.15 }); brim(g, '#7a6a45');
    g.box(0.38, 0.42, 0.05, 0, 0.05, 0.2, WOOD);
    for (const x of [-0.12, 0, 0.12]) g.box(0.015, 0.4, 0.01, x, 0.06, 0.23, BARK);
    g.box(0.38, 0.04, 0.02, 0, 0.13, 0.23, c).box(0.38, 0.04, 0.02, 0, 0.36, 0.23, c).ball(0.025, 0.13, 0.27, 0.24, '#f3d36b', 0);
  },
  shooter(g, c) {
    person(g, { coat: '#6d7f45', legs: '#4d4233' }); brim(g, c, 0.18); rifle(g);
    g.box(0.2, 0.07, 0.03, 0, 0.32, 0.1, '#f3e6cf');
  },
  heavy(g, c) {
    person(g, { coat: c, legs: '#2f3d4f', wide: 1.4 }); beard(g, '#c9622a'); beanie(g, '#2f3d4f');
    for (const y of [0.17, 0.26]) g.box(0.39, 0.03, 0.26, 0, y, 0, shade(c, 0.6));
    g.box(0.045, 0.6, 0.045, 0.28, 0.06, 0.1, WOOD).box(0.04, 0.16, 0.22, 0.28, 0.5, 0.14, STEEL);
  },
  siege(g, c) {
    g.at(-0.2, 0, -0.1, (h) => { person(h, { coat: c, legs: '#3f5673' }); beanie(h, '#4d8a4b'); }, 0.3, 0.8);
    g.cyl(0.13, 0.13, 0.05, 0.02, 0.08, 0.08, BARK, 10, 0, 0, Math.PI / 2).cyl(0.13, 0.13, 0.05, 0.26, 0.08, 0.08, BARK, 10, 0, 0, Math.PI / 2);
    g.cyl(0.08, 0.1, 0.5, 0.14, 0.05, 0.14, '#7d8890', 8, 0.95).ball(0.07, 0.14, 0.46, 0.36, '#d9a860', 0);
    g.ball(0.06, -0.08, 0.06, 0.25, '#d9a860', 0).ball(0.05, 0.02, 0.05, 0.32, '#c8954c', 0);
  },
  hero(g, c) {
    g.at(0, 0, 0, (h) => {
      person(h, { coat: c, legs: '#2f3d4f', wide: 1.25 });
      h.box(0.24, 0.2, 0.06, 0, 0.2, 0.11, '#f4f1ea').box(0.24, 0.05, 0.21, 0, 0.47, 0, '#f4f1ea');
      h.cyl(0.14, 0.17, 0.09, 0, 0.53, 0, '#7a4a2b', 8).box(0.05, 0.14, 0.07, -0.14, 0.42, 0, '#7a4a2b').box(0.05, 0.14, 0.07, 0.14, 0.42, 0, '#7a4a2b');
      h.cyl(0.07, 0.09, 0.72, 0.26, 0, 0.12, BARK, 6);
      h.cyl(0, 0.13, 0.2, 0.26, 0.5, 0.12, '#2f6b45', 6).cyl(0, 0.1, 0.18, 0.26, 0.66, 0.12, '#3b8052', 6);
    }, 0, 1.45);
  },
};

const WILD: Record<Role, (g: Geo, c: string) => void> = {
  grunt(g, c) {
    beast(g, { fur: '#3a3a42', dark: '#26262c', snout: '#b08a5e', len: 0.36, high: 0.24, wide: 0.28, leg: 0.1, ears: 'round' });
    g.box(0.3, 0.05, 0.08, 0, 0.32, 0.1, c);
  },
  scout(g, c) {
    beast(g, { fur: '#8d95a0', dark: '#59616c', snout: '#dfe4e8', len: 0.44, high: 0.18, wide: 0.2, leg: 0.17, ears: 'point', tail: 0.24 });
    g.box(0.22, 0.05, 0.08, 0, 0.33, 0.14, c);
  },
  guard(g, c) {
    beast(g, { fur: '#6b5444', dark: '#46362b', snout: '#c4a283', len: 0.34, high: 0.18, wide: 0.28, leg: 0.06, ears: 'round' });
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * 6.28 * 3, z = -0.2 + (i % 6) * 0.06;
      g.cyl(0, 0.018, 0.24, Math.sin(a) * 0.12, 0.17 + Math.abs(Math.cos(a)) * 0.07, z, i % 2 ? '#f4ecd8' : '#d9c9a4', 3, -0.75, 0, -Math.sin(a) * 0.9);
    }
    g.box(0.24, 0.04, 0.06, 0, 0.17, 0.19, c);
  },
  shooter(g, c) {
    const k = '#23262f', w = '#343947';
    g.blob(0.12, 0.13, 0.19, 0, 0.36, 0, k).box(0.16, 0.14, 0.14, 0, 0.44, 0.17, k).cyl(0, 0.045, 0.14, 0, 0.42, 0.3, '#8b8f98', 4, 1.57);
    g.box(0.24, 0.03, 0.2, -0.2, 0.4, -0.02, w, 0, 0, -0.35).box(0.24, 0.03, 0.2, 0.2, 0.4, -0.02, w, 0, 0, 0.35);
    g.box(0.12, 0.03, 0.16, 0, 0.35, -0.23, w).box(0.025, 0.03, 0.02, -0.05, 0.53, 0.24, '#fff').box(0.025, 0.03, 0.02, 0.05, 0.53, 0.24, '#fff');
    g.box(0.18, 0.04, 0.06, 0, 0.43, 0.11, c).ball(0.05, 0, 0.17, 0.02, '#9aa3ab', 0);
  },
  heavy(g, c) {
    beast(g, { fur: '#8a5433', dark: '#5c351e', snout: '#d3a679', len: 0.48, high: 0.3, wide: 0.37, leg: 0.13, ears: 'round', hump: true });
    g.box(0.39, 0.05, 0.09, 0, 0.4, 0.14, c);
  },
  siege(g, c) {
    beast(g, { fur: '#f4f1e8', dark: '#cfc8b8', snout: '#e0d8c8', len: 0.38, high: 0.24, wide: 0.24, leg: 0.17, ears: 'point' });
    g.cyl(0.01, 0.025, 0.18, -0.06, 0.5, 0.22, DARK, 4, -0.5).cyl(0.01, 0.025, 0.18, 0.06, 0.5, 0.22, DARK, 4, -0.5);
    g.box(0.08, 0.12, 0.04, 0, 0.2, 0.38, '#fffdf5').box(0.26, 0.05, 0.12, 0, 0.4, -0.04, c);
    g.ball(0.09, -0.24, 0.09, 0.22, '#8b949c', 0).ball(0.07, -0.14, 0.07, 0.34, '#737c85', 0).ball(0.07, 0.26, 0.07, 0.24, '#8b949c', 0);
  },
  hero(g, c) {
    g.at(0, 0, 0, (h) => {
      beast(h, { fur: '#5f3a26', dark: '#3c2316', snout: '#b98d66', len: 0.46, high: 0.32, wide: 0.4, leg: 0.13, ears: 'round', hump: true });
      h.box(0.33, 0.03, 0.22, 0, 0.545, 0.05, '#c9c4bb').box(0.42, 0.05, 0.08, 0, 0.4, 0.14, c);
      h.box(0.05, 0.02, 0.12, 0.1, 0.62, 0.3, '#e7b7a6');
    }, 0, 1.4);
  },
};

const FEDS: Record<Role, (g: Geo, c: string) => void> = {
  grunt(g, c) {
    person(g, { coat: '#c7b684', legs: '#4d5a3a' }); brim(g, '#7b5a35', 0.21); g.box(0.1, 0.1, 0.02, -0.06, 0.2, 0.1, c);
    g.box(0.14, 0.18, 0.025, 0.16, 0.2, 0.13, WOOD, -0.3).box(0.11, 0.14, 0.01, 0.16, 0.22, 0.147, '#fff', -0.3);
  },
  scout(g, c) {
    for (const x of [-0.17, 0.17]) for (const z of [-0.16, 0.17]) g.cyl(0.1, 0.1, 0.09, x, 0.055, z, DARK, 10, 0, 0, Math.PI / 2);
    g.box(0.22, 0.12, 0.44, 0, 0.13, 0, c).box(0.3, 0.03, 0.12, 0, 0.25, 0.18, DARK).box(0.08, 0.05, 0.02, 0, 0.17, 0.23, '#fff6c9');
    g.at(0, 0.13, -0.06, (h) => { person(h, { coat: '#c7b684', legs: '#4d5a3a' }); brim(h, '#7b5a35', 0.17); }, 0, 0.8);
  },
  guard(g, c) {
    person(g, { coat: '#39455c', legs: '#262e3d', wide: 1.15 });
    g.ball(0.15, 0, 0.47, -0.01, c, 1).box(0.2, 0.08, 0.03, 0, 0.4, 0.12, '#bfe6f5');
    g.box(0.36, 0.42, 0.03, 0, 0.06, 0.21, '#bcd4e0').box(0.36, 0.09, 0.035, 0, 0.26, 0.212, c);
  },
  shooter(g, c) {
    person(g, { coat: '#7d8a55', legs: '#4d5a3a' }); rifle(g); g.box(0.05, 0.05, 0.05, 0.17, 0.27, 0.38, '#ff7fae');
    g.box(0.24, 0.07, 0.22, 0, 0.51, 0, c).box(0.2, 0.02, 0.1, 0, 0.51, 0.15, shade(c, 0.8));
  },
  heavy(g, c) {
    person(g, { coat: '#3c424b', legs: '#262a30', wide: 1.35, skin: '#2f343c' });
    g.ball(0.155, 0, 0.47, -0.01, '#4a525d', 1).box(0.2, 0.06, 0.03, 0, 0.42, 0.13, '#ffb347');
    g.box(0.3, 0.14, 0.05, 0, 0.17, 0.13, '#575f6a').box(0.2, 0.04, 0.02, 0, 0.23, 0.16, c);
    g.box(0.07, 0.08, 0.42, 0.21, 0.22, 0.16, DARK).box(0.05, 0.1, 0.05, 0.21, 0.14, 0.12, DARK);
  },
  siege(g, c) {
    g.at(-0.2, 0, -0.08, (h) => { person(h, { coat: '#6a7385', legs: '#3a404c' }); h.box(0.05, 0.16, 0.02, 0, 0.17, 0.1, c).box(0.24, 0.05, 0.2, 0, 0.52, -0.01, '#5a3d28'); }, 0.2, 0.85);
    g.box(0.26, 0.24, 0.26, 0.13, 0.08, 0.05, '#9aa4ad').box(0.22, 0.02, 0.02, 0.13, 0.2, 0.185, DARK).box(0.3, 0.06, 0.3, 0.13, 0.32, 0.05, c);
    g.cyl(0.05, 0.05, 0.06, 0.04, 0, 0.05, DARK).cyl(0.05, 0.05, 0.06, 0.22, 0, 0.05, DARK);
    for (let i = 0; i < 4; i++) g.box(0.15, 0.012, 0.19, 0.13 + (i % 2) * 0.03, 0.4 + i * 0.045, 0.08 + i * 0.04, '#fffdf4', 0.25 + i * 0.12, i * 0.4);
  },
  hero(g, c) {
    g.at(0, 0, 0, (h) => {
      person(h, { coat: '#2f3a52', legs: '#232b3c', wide: 1.3 }); brim(h, '#6b4b2c', 0.24);
      h.box(0.24, 0.03, 0.22, 0, 0.53, 0, c).box(0.07, 0.17, 0.02, 0, 0.17, 0.125, c);
      h.box(0.12, 0.04, 0.02, 0, 0.37, 0.105, '#8a5a34').box(0.06, 0.05, 0.02, -0.1, 0.27, 0.125, '#ffd45e').box(0.06, 0.05, 0.02, 0.1, 0.27, 0.125, '#ffd45e');
      h.box(0.18, 0.16, 0.08, 0.3, 0.04, 0.05, '#6b4b2c').box(0.08, 0.03, 0.03, 0.3, 0.2, 0.05, DARK);
    }, 0, 1.45);
  },
};

const TOURISTS: Record<Role, (g: Geo, c: string) => void> = {
  grunt(g, c) {
    person(g, { coat: c, legs: '#e8d6ac' }); g.box(0.24, 0.05, 0.22, 0, 0.51, 0, '#fff').box(0.2, 0.05, 0.18, 0, 0.55, 0, '#ff6f5e').box(0.22, 0.02, 0.1, 0, 0.51, 0.14, '#ff6f5e');
    g.box(0.24, 0.24, 0.13, 0, 0.13, -0.15, '#ffc233').box(0.26, 0.07, 0.09, 0, 0.37, -0.15, '#ff6f5e');
    g.box(0.02, 0.42, 0.02, 0.21, 0, 0.13, STEEL);
  },
  scout(g, c) {
    g.at(0, 0, 0, (h) => {
      person(h, { coat: '#ff6f5e', legs: SKIN }); h.box(0.23, 0.045, 0.21, 0, 0.47, 0, c).box(0.2, 0.06, 0.18, 0, 0.53, 0, '#5b3a24');
      h.box(0.1, 0.05, 0.16, -0.07, 0, 0.03, '#d9ff57').box(0.1, 0.05, 0.16, 0.07, 0, 0.03, '#d9ff57').box(0.13, 0.12, 0.01, 0, 0.18, 0.1, '#fff');
    });
  },
  guard(g, c) {
    person(g, { coat: '#ffffff', legs: '#27415c', wide: 1.1 }); g.box(0.26, 0.05, 0.2, 0, 0.27, 0, c);
    g.cyl(0.02, 0.4, 0.17, 0, 0.56, 0.05, c, 8).cyl(0.02, 0.27, 0.115, 0, 0.625, 0.05, '#ffffff', 8).cyl(0.02, 0.14, 0.06, 0, 0.69, 0.05, c, 8);
    g.box(0.02, 0.5, 0.02, 0.19, 0.15, 0.06, DARK);
  },
  shooter(g, c) {
    person(g, { coat: '#ff8c6b', legs: '#d8c69a' }); brim(g, '#f4e3a8', 0.22); g.box(0.24, 0.03, 0.22, 0, 0.55, 0, c);
    g.box(0.15, 0.11, 0.08, 0, 0.24, 0.17, DARK).cyl(0.05, 0.065, 0.2, 0, 0.2, 0.3, '#eceff1', 8, 1.57).cyl(0.045, 0.045, 0.02, 0, 0.29, 0.41, '#7fd8ff', 8, 1.57);
  },
  heavy(g, c) {
    person(g, { coat: '#41566b', legs: '#6a5638', wide: 1.35 }); g.box(0.4, 0.05, 0.27, 0, 0.2, 0, '#ff9f1c').box(0.12, 0.18, 0.26, 0, 0.15, 0, c);
    beard(g, '#3b2a1d'); g.box(0.24, 0.07, 0.22, 0, 0.51, 0, c).box(0.2, 0.02, 0.1, 0, 0.51, 0.15, shade(c, 0.7)); rifle(g);
  },
  siege(g, c) {
    g.at(-0.2, 0, -0.05, (h) => { person(h, { coat: '#ff9f1c', legs: '#27415c' }); beanie(h, c); }, 0.2, 0.85);
    g.box(0.3, 0.09, 0.3, 0.14, 0, 0.06, '#e94f3d').box(0.3, 0.02, 0.3, 0.14, 0.09, 0.06, '#fff');
    for (const [x, z] of [[0.06, 0], [0.22, 0], [0.06, 0.13], [0.22, 0.13]]) g.cyl(0.04, 0.045, 0.24, x, 0.1, z, '#e94f3d', 6, 0.35).cyl(0, 0.045, 0.08, x, 0.32, z + 0.09, '#ffd23f', 6, 0.35);
  },
  hero(g, c) {
    // An inflatable moose. It is not to scale and it does not deflate.
    const m = '#b9764a';
    g.blob(0.27, 0.25, 0.36, 0, 0.55, -0.05, m).blob(0.16, 0.17, 0.2, 0, 0.86, 0.29, m).blob(0.14, 0.12, 0.15, 0, 0.8, 0.46, '#d99b6c');
    for (const x of [-0.15, 0.15]) for (const z of [-0.24, 0.15]) g.cyl(0.085, 0.07, 0.38, x, 0, z, shade(m, 0.85), 8);
    for (const x of [-1, 1]) {
      g.blob(0.19, 0.05, 0.1, x * 0.24, 0.98, 0.25, '#ffdf8a').blob(0.045, 0.13, 0.05, x * 0.36, 1.05, 0.25, '#ffdf8a').blob(0.045, 0.11, 0.05, x * 0.24, 1.05, 0.25, '#ffdf8a');
      g.ball(0.035, x * 0.1, 0.93, 0.44, '#fff', 0).ball(0.02, x * 0.1, 0.93, 0.475, DARK, 0);
    }
    g.blob(0.3, 0.07, 0.17, 0, 0.6, -0.02, c).cyl(0.03, 0.03, 0.05, 0.24, 0.66, -0.15, '#fff', 6);
  },
};

const BY_TRIBE = { family: FAMILY, wild: WILD, feds: FEDS, tourists: TOURISTS };

export function unitModel(g: Geo, tribe: TribeId, role: Role): void {
  BY_TRIBE[tribe][role](g, TRIBES[tribe].color);
}

/** The craft a unit rides in. The unit itself is drawn smaller, on top. */
export function boatModel(g: Geo, tribe: TribeId, big: boolean): void {
  const c = TRIBES[tribe].color;
  if (tribe === 'wild') {
    const body = big ? '#23262f' : '#8a6248';
    const s = big ? 1.15 : 0.95;
    g.at(0, 0, 0, (h) => {
      h.blob(0.21, 0.15, 0.4, 0, 0.04, 0, body).blob(0.13, 0.1, 0.14, 0, 0.08, 0.36, body);
      if (big) h.blob(0.17, 0.08, 0.33, 0, -0.03, 0.07, '#f4f6f7').box(0.05, 0.05, 0.1, -0.13, 0.11, 0.3, '#fff').box(0.05, 0.05, 0.1, 0.13, 0.11, 0.3, '#fff').cyl(0.01, 0.07, 0.24, 0, 0.14, -0.2, body, 4);
      else h.box(0.16, 0.02, 0.1, 0, 0.04, 0.48, '#e9ddd0');
      h.box(0.4, 0.03, 0.12, 0, 0.02, -0.4, body);
      h.box(0.3, 0.04, 0.08, 0, 0.17, -0.04, c);
    }, 0, s);
    return;
  }
  const hull = tribe === 'family' ? (big ? '#3f6f5b' : '#9aa7ae') : tribe === 'feds' ? '#e9edf0' : big ? '#ffffff' : c;
  const L = big ? 0.78 : 0.62, W = big ? 0.4 : 0.32, H = big ? 0.2 : 0.14;
  g.box(W, H, L * 0.72, 0, -0.05, -L * 0.1, hull).cyl(W * 0.5, W * 0.4, H, 0, -0.05, L * 0.26, hull, 4).cyl(W * 0.52, W * 0.52, 0.045, 0, H - 0.07, L * 0.26, c, 4);
  g.box(W * 1.04, 0.045, L * 0.74, 0, H - 0.07, -L * 0.1, c).box(W * 0.8, 0.02, L * 0.66, 0, H - 0.03, -L * 0.1, '#d9bd8c');
  if (big) {
    g.box(0.24, 0.2, 0.2, 0, H - 0.03, -0.24, '#fff').box(0.26, 0.04, 0.23, 0, H + 0.17, -0.24, c).box(0.2, 0.08, 0.01, 0, H + 0.06, -0.135, '#6fc7e8');
    g.cyl(0.012, 0.016, 0.3, 0, H + 0.2, -0.26, DARK, 5).box(0.13, 0.08, 0.01, 0.07, H + 0.41, -0.26, c);
  }
}

/* ------------------------------------------------------------- landscape */

export function spruce(g: Geo, x: number, z: number, s: number, tone: string, y = 0): void {
  g.at(x, y, z, (h) => {
    h.cyl(0.03, 0.04, 0.12, 0, 0, 0, BARK, 5);
    h.cyl(0.03, 0.2, 0.25, 0, 0.09, 0, shade(tone, 0.82), 7).cyl(0.02, 0.16, 0.23, 0, 0.24, 0, tone, 7).cyl(0, 0.11, 0.23, 0, 0.39, 0, shade(tone, 1.18), 7);
  }, x * 9, s);
}

export function mountain(g: Geo, seed: number, rock: string): void {
  const h = 0.58 + (seed % 5) * 0.045, t = seed * 1.7;
  g.cyl(0.13, 0.5, h * 0.72, 0, 0, 0, rock, 6, 0, t);
  g.cyl(0, 0.17, h * 0.34, 0, h * 0.68, 0, '#f6fbff', 6, 0, t);
  g.cyl(0.03, 0.24, h * 0.42, 0.25, 0, 0.2, shade(rock, 0.88), 5, 0, t + 1).cyl(0, 0.06, 0.07, 0.25, h * 0.38, 0.2, '#f6fbff', 5, 0, t + 1);
  g.cyl(0.02, 0.19, h * 0.3, -0.29, 0, 0.17, shade(rock, 1.08), 5, 0, t + 2);
}

export function resourceModel(g: Geo, kind: Resource): void {
  switch (kind) {
    case 'berries':
      for (const [x, z, s] of [[-0.2, 0.06, 1], [0.14, -0.14, 1.15], [0.17, 0.2, 0.85]]) {
        g.blob(0.15 * s, 0.12 * s, 0.15 * s, x, 0.09 * s, z, '#3f8f47');
        for (let i = 0; i < 6; i++) g.ball(0.032, x + Math.cos(i * 1.05) * 0.12 * s, (0.11 + (i % 2) * 0.05) * s, z + Math.sin(i * 1.05) * 0.12 * s, i % 3 ? '#e8336d' : '#5a4fcf', 0);
      }
      break;
    case 'soil':
      for (let i = 0; i < 4; i++) g.box(0.66, 0.05, 0.1, 0, 0, -0.27 + i * 0.18, '#6f4a2d').box(0.6, 0.025, 0.05, 0, 0.045, -0.27 + i * 0.18, '#89603d');
      g.cyl(0, 0.05, 0.12, -0.2, 0.05, -0.09, '#7dc04b', 4).cyl(0, 0.05, 0.12, 0.17, 0.05, 0.09, '#7dc04b', 4).cyl(0, 0.05, 0.1, 0.05, 0.05, -0.27, '#7dc04b', 4);
      break;
    case 'deer':
      g.at(0, 0, 0, (h) => {
        beast(h, { fur: '#b9774a', dark: '#7d4c2d', snout: '#e7c6a4', len: 0.34, high: 0.15, wide: 0.17, leg: 0.17, ears: 'point' });
        h.box(0.1, 0.09, 0.03, 0, 0.21, -0.18, '#fff');
        for (const x of [-1, 1]) h.box(0.02, 0.15, 0.02, x * 0.07, 0.4, 0.2, '#ead9b5', 0, 0, -x * 0.35).box(0.02, 0.09, 0.02, x * 0.12, 0.47, 0.22, '#ead9b5', 0.6, 0, -x * 0.2);
      }, 0.7);
      break;
    case 'ore':
      g.ball(0.1, 0.27, 0.07, 0.3, '#ffcf3b', 0).ball(0.075, 0.12, 0.05, 0.38, '#ffdf74', 0).ball(0.06, 0.39, 0.05, 0.19, '#ffcf3b', 0).ball(0.05, -0.12, 0.45, 0.16, '#ffcf3b', 0);
      break;
    case 'salmon':
      for (const [x, z, t] of [[-0.15, 0.1, 0.6], [0.17, -0.07, 0.9], [0.02, -0.27, 0.4]]) {
        g.at(x, 0, z, (h) => { h.blob(0.055, 0.06, 0.15, 0, 0, 0, '#f0705a').box(0.02, 0.1, 0.07, 0, -0.05, -0.17, '#c94b3c').box(0.03, 0.05, 0.05, 0, 0.03, -0.01, '#c94b3c').box(0.06, 0.04, 0.04, 0, 0.0, 0.12, '#6f8f8c'); }, t);
      }
      break;
    case 'crab':
      g.at(0, 0.02, 0, (h) => {
        h.blob(0.17, 0.08, 0.13, 0, 0.09, 0, '#e4572e');
        for (const x of [-1, 1]) {
          for (let i = 0; i < 3; i++) h.box(0.14, 0.025, 0.03, x * 0.2, 0.05, -0.08 + i * 0.07, '#b93d1b', 0, 0, x * 0.5);
          h.box(0.05, 0.04, 0.12, x * 0.17, 0.08, 0.15, '#e4572e').blob(0.055, 0.045, 0.07, x * 0.14, 0.1, 0.23, '#f3744c').ball(0.022, x * 0.05, 0.18, 0.1, DARK, 0);
        }
      }, 0.5);
      break;
  }
}

export function buildingModel(g: Geo, kind: Building, color: string): void {
  switch (kind) {
    case 'garden':
      for (let i = 0; i < 4; i++) {
        g.box(0.78, 0.07, 0.13, 0, 0, -0.3 + i * 0.2, '#6b4529');
        for (let j = 0; j < 5; j++) g.blob(0.055, 0.06, 0.055, -0.3 + j * 0.15, 0.11, -0.3 + i * 0.2, i % 2 ? '#8fd14f' : '#58a83f');
      }
      g.box(0.03, 0.4, 0.03, 0.02, 0, 0, WOOD).box(0.28, 0.03, 0.03, 0.02, 0.25, 0, WOOD).box(0.16, 0.15, 0.08, 0.02, 0.14, 0, color).ball(0.07, 0.02, 0.42, 0, '#f1dfae', 0);
      break;
    case 'lumber':
      g.box(0.34, 0.2, 0.3, 0.2, 0, -0.22, WOOD).roof(0.42, 0.17, 0.4, 0.2, 0.2, -0.22, color).box(0.09, 0.13, 0.02, 0.2, 0, -0.06, BARK);
      for (const [x, y] of [[-0.12, 0], [0, 0], [0.12, 0], [-0.06, 0.1], [0.06, 0.1], [0, 0.2]]) g.cyl(0.055, 0.055, 0.36, x + 0.1, y - 0.13, 0.24, '#a9713f', 7, 0, 0, Math.PI / 2).cyl(0.03, 0.03, 0.365, x + 0.1, y - 0.13, 0.24, '#e6c391', 7, 0, 0, Math.PI / 2);
      g.cyl(0.07, 0.08, 0.08, -0.3, 0, 0.08, '#c08a54', 8).cyl(0.06, 0.07, 0.06, -0.33, 0, -0.22, '#c08a54', 8);
      break;
    case 'mine':
      g.box(0.34, 0.33, 0.12, 0.12, 0, 0.36, BARK).box(0.24, 0.26, 0.13, 0.12, 0, 0.365, '#15120f').box(0.42, 0.06, 0.15, 0.12, 0.31, 0.36, WOOD);
      g.box(0.16, 0.1, 0.13, -0.2, 0.03, 0.4, STEEL).ball(0.06, -0.22, 0.15, 0.4, '#ffcf3b', 0).ball(0.05, -0.16, 0.15, 0.41, '#ffdf74', 0).box(0.1, 0.07, 0.01, 0.12, 0.4, 0.44, color);
      break;
    case 'dock':
      g.box(0.3, 0.05, 0.86, 0, 0.2, 0, '#c1905b');
      for (let i = 0; i < 5; i++) g.box(0.3, 0.008, 0.015, 0, 0.25, -0.34 + i * 0.17, BARK);
      for (const x of [-0.16, 0.16]) for (const z of [-0.36, 0.36]) g.cyl(0.03, 0.03, 0.6, x, -0.24, z, BARK, 6);
      g.box(0.26, 0.17, 0.2, 0.27, 0.2, -0.24, '#f3ead6').roof(0.32, 0.12, 0.28, 0.27, 0.37, -0.24, color).box(0.28, 0.05, 0.24, 0.27, 0.15, -0.24, WOOD);
      break;
    case 'sawmill':
      g.box(0.5, 0.24, 0.34, -0.05, 0, -0.16, WOOD).roof(0.6, 0.22, 0.46, -0.05, 0.24, -0.16, color).box(0.5, 0.06, 0.16, 0, 0, 0.24, BARK);
      g.cyl(0.15, 0.15, 0.02, 0.05, 0.11, 0.24, '#dfe6ea', 14, 1.57).cyl(0.06, 0.06, 0.4, 0.05, -0.1, 0.24, '#a9713f', 7, 0, 0, 1.57);
      g.cyl(0.12, 0.2, 0.12, 0.33, 0, 0, '#e9c98f', 8);
      break;
    case 'smokehouse':
      g.box(0.36, 0.36, 0.32, 0, 0, -0.08, '#7a4a2e').roof(0.46, 0.22, 0.44, 0, 0.36, -0.08, color).box(0.12, 0.22, 0.02, -0.06, 0, 0.09, BARK).box(0.08, 0.2, 0.08, 0.1, 0.45, -0.12, '#7f8a92');
      g.ball(0.07, 0.12, 0.72, -0.12, '#eef2f3', 0).ball(0.1, 0.19, 0.84, -0.12, '#ffffff', 0);
      g.box(0.02, 0.3, 0.02, -0.34, 0, 0.26, WOOD).box(0.02, 0.3, 0.02, 0.3, 0, 0.26, WOOD).box(0.66, 0.02, 0.02, -0.02, 0.29, 0.26, WOOD);
      for (let i = 0; i < 4; i++) g.blob(0.035, 0.08, 0.02, -0.22 + i * 0.14, 0.2, 0.26, '#f0705a');
      break;
  }
}

export function cacheModel(g: Geo, wreck: boolean): void {
  if (wreck) {
    g.at(0, 0, 0, (h) => {
      h.box(0.34, 0.16, 0.5, 0, 0.0, 0, '#7b5a3e', 0.12, 0, 0.35).cyl(0.24, 0.16, 0.16, 0.0, 0.06, 0.28, '#6b4c33', 4, 0.12, Math.PI / 4, 0.35);
      h.cyl(0.02, 0.025, 0.55, -0.08, 0.08, 0, BARK, 5, 0, 0, 0.5).box(0.18, 0.16, 0.01, -0.26, 0.36, 0, '#f0e6d0', 0, 0, 0.5);
      h.box(0.14, 0.11, 0.11, 0.24, 0, -0.26, WOOD).box(0.15, 0.03, 0.12, 0.24, 0.1, -0.26, '#ffcf3b');
    }, 0.6);
    return;
  }
  g.box(0.28, 0.2, 0.22, 0.06, 0, 0.1, WOOD).box(0.3, 0.05, 0.24, 0.06, 0.18, 0.1, '#ffcf3b').box(0.2, 0.16, 0.18, -0.22, 0, 0.2, shade(WOOD, 0.8));
  g.roof(0.44, 0.34, 0.44, -0.02, 0, -0.2, '#d8cfb8').box(0.05, 0.06, 0.02, 0.06, 0.1, 0.215, '#ffcf3b');
}

/* ----------------------------------------------------------------- towns */

function flag(g: Geo, x: number, z: number, h: number, c: string): void {
  g.cyl(0.012, 0.016, h, x, 0, z, '#f4ecd8', 5).box(0.18, 0.11, 0.012, x + 0.1, h - 0.12, z, c);
}

function house(g: Geo, t: TribeId, s: number, big: boolean): void {
  const c = TRIBES[t].color;
  g.at(0, 0, 0, (h) => {
    if (t === 'family') {
      for (let i = 0; i < 4; i++) h.box(0.4, 0.052, 0.3, 0, i * 0.056, 0, i % 2 ? '#a8703f' : '#955f34');
      h.roof(0.5, 0.21, 0.42, 0, 0.22, 0, c).box(0.08, 0.26, 0.08, 0.12, 0.24, -0.08, '#8d959b').box(0.09, 0.15, 0.02, -0.08, 0, 0.15, '#5a3520').box(0.09, 0.08, 0.02, 0.09, 0.08, 0.15, '#ffe28a');
      if (big) h.ball(0.045, 0.13, 0.55, -0.08, '#fff', 0).ball(0.065, 0.18, 0.64, -0.08, '#fff', 0);
    } else if (t === 'wild') {
      h.blob(0.27, 0.27, 0.24, 0, 0.06, -0.03, '#87919a').blob(0.23, 0.13, 0.2, 0, 0.25, -0.04, c).cyl(0.11, 0.13, 0.05, 0, 0.0, 0.18, '#15120f', 9, 1.45).ball(0.07, 0.2, 0.05, 0.16, '#a3acb4', 0);
      spruce(h, -0.2, -0.1, 0.6, '#2f7d46', 0.1);
    } else if (t === 'feds') {
      h.box(0.4, 0.22, 0.3, 0, 0, 0, '#f2ead6').roof(0.48, 0.17, 0.4, 0, 0.22, 0, c).box(0.09, 0.15, 0.02, 0, 0, 0.15, '#4d5a3a').box(0.08, 0.08, 0.02, -0.13, 0.08, 0.15, '#7fd0ec').box(0.08, 0.08, 0.02, 0.13, 0.08, 0.15, '#7fd0ec');
      if (big) h.cyl(0.01, 0.02, 0.42, 0.15, 0.25, -0.06, STEEL, 4).ball(0.03, 0.15, 0.68, -0.06, '#ff5a4d', 0);
    } else {
      h.box(0.42, 0.24, 0.28, 0, 0, 0, '#ffffff').box(0.36, 0.11, 0.02, 0, 0.09, 0.14, '#7fd8ff').roof(0.34, 0.3, 0.46, 0, 0.2, 0, c).box(0.08, 0.13, 0.03, 0, 0, 0.145, '#ff8c6b');
      if (big) h.box(0.12, 0.16, 0.02, 0, 0.26, 0.13, '#bfeeff');
    }
  }, 0, s);
}

export function cityModel(g: Geo, c: City): void {
  if (!c.tribe) {
    g.at(-0.05, 0, -0.05, (h) => h.roof(0.42, 0.34, 0.42, 0, 0, 0, '#f0e4c6').box(0.02, 0.36, 0.02, 0.21, 0, 0, WOOD).box(0.02, 0.36, 0.02, -0.21, 0, 0, WOOD), 0.75);
    g.at(-0.24, 0, 0.3, (h) => { h.cyl(0.02, 0.05, 0.16, 0, 0, 0, '#ffb02e', 5); for (let i = 0; i < 6; i++) h.ball(0.035, Math.cos(i * 1.05) * 0.1, 0.02, Math.sin(i * 1.05) * 0.1, '#8b949c', 0); });
    return;
  }
  const n = Math.min(c.level, 7);
  const cap = c.capitalOf !== null;
  const spots: [number, number, number][] = [[0.33, -0.2, 0.56], [-0.2, 0.33, 0.56], [-0.33, -0.33, 0.6], [0.06, -0.38, 0.5], [-0.38, 0.03, 0.5], [0.4, -0.42, 0.42]];
  g.at(-0.07, 0, -0.07, (h) => house(h, c.tribe!, cap ? 1.08 : 0.92, true), Math.PI / 4);
  for (let i = 0; i < n - 1; i++) g.at(spots[i][0], 0, spots[i][1], (h) => house(h, c.tribe!, spots[i][2], false), Math.PI / 4 + (i % 2 ? 0.5 : -0.4));
  if (cap) flag(g, -0.42, 0.42, 0.72, TRIBES[c.tribe].color);
  if (c.stockade) {
    for (let i = 0; i < 9; i++) {
      const v = -0.46 + i * 0.115;
      for (const [x, z] of [[v, 0.47], [v, -0.47], [0.47, v], [-0.47, v]]) {
        if (Math.abs(v) < 0.09 && z === 0.47) continue;
        g.cyl(0.045, 0.05, 0.2, x, 0, z, '#a9713f', 5).cyl(0, 0.045, 0.06, x, 0.2, z, '#c98f58', 5);
      }
    }
  }
  for (let i = 0; i < c.landmarks; i++) {
    // Landmark: a lighthouse.
    g.at(0.43, 0, 0.05 - i * 0.2, (h) => h.cyl(0.05, 0.075, 0.5, 0, 0, 0, '#fff', 8).cyl(0.061, 0.068, 0.12, 0, 0.16, 0, '#e94f3d', 8).cyl(0.045, 0.045, 0.08, 0, 0.5, 0, '#ffe28a', 8).cyl(0, 0.07, 0.08, 0, 0.58, 0, '#e94f3d', 8));
  }
}

