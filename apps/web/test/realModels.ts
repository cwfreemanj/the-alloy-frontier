/**
 * Lets the real model loaders run in Node, with no browser and no GPU: files come from disk and pictures are left blank
 * (as characters.test.ts does). Call it in a `beforeAll`, then load with loadCharacters() or loadCreatures().
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';

const MODELS = resolve(__dirname, '../public/models');

export function serveModels(): void {
  const g = globalThis as Record<string, unknown>;
  // three's FileLoader builds a Request from a relative URL, which Node rejects; keep just the URL.
  g.Request = class {
    constructor(readonly url: string) {}
  };
  g.ProgressEvent ??= class {
    constructor(
      readonly type: string,
      init: Record<string, unknown> = {},
    ) {
      Object.assign(this, init);
    }
  };
  globalThis.fetch = (async (input: unknown) => {
    const url = typeof input === 'object' && input && 'url' in input ? String((input as { url: string }).url) : String(input);
    const path = resolve(MODELS, url.replace(/^.*\/models\//, '').replace(/\?.*$/, ''));
    return new Response(readFileSync(path), { status: 200, headers: { 'content-type': path.endsWith('.json') ? 'application/json' : 'application/octet-stream' } });
  }) as typeof fetch;
  g.self = globalThis;
  g.Image = class {
    width = 1;
    height = 1;
    onload?: () => void;
    set src(_v: string) {
      setTimeout(() => this.onload?.());
    }
  };
  THREE.TextureLoader.prototype.load = function (_url: string, onLoad?: (t: THREE.Texture) => void) {
    const t = new THREE.Texture();
    setTimeout(() => onLoad?.(t));
    return t;
  } as typeof THREE.TextureLoader.prototype.load;
  delete g.createImageBitmap;
}
