/*
 * Displacement adapted from Liquid Glass UI's controls/glass/runtime.ts
 * https://github.com/bilalgursen/liquid-glass/blob/476bd84cf60d344ce76c76625bfde2ece43bfe4b/src/components/liquid-glass/controls/glass/runtime.ts
 *
 * MIT License
 *
 * Copyright (c) 2026 Bilal Abdullah Gürşen
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

const filterId = 'printing-compare-refraction';
const svgNamespace = 'http://www.w3.org/2000/svg';

function svgElement(name, attributes) {
  const node = document.createElementNS(svgNamespace, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

function displacementImage() {
  const size = 48;
  const map = document.createElement('canvas');
  map.width = map.height = size;
  const context = map.getContext('2d');
  if (!context) return null;

  // The upstream rounded-box distance is a circle when both half extents and radius match.
  // Its finite-difference gradient points outward. Refraction samples inward along that
  // gradient, strongest at the rim with the upstream smooth step and exponent.
  const pixels = context.createImageData(size, size);
  const radius = .5;
  const step = .01;
  const bevelEdge = .12;
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const x = (column + .5) / size - radius;
      const y = (row + .5) / size - radius;
      const distance = Math.hypot(x, y);
      const gradientX = Math.hypot(x + step, y) - distance;
      const gradientY = Math.hypot(x, y + step) - distance;
      const length = Math.hypot(gradientX, gradientY);
      const t = Math.max(0, Math.min(1, (radius - distance) / bevelEdge));
      const edge = 1 - t * t * (3 - 2 * t);
      const shift = length ? -.43 * edge ** 1.6 / length : 0;
      const offset = (row * size + column) * 4;
      pixels.data[offset] = (0.5 + gradientX * shift) * 255;
      pixels.data[offset + 1] = (0.5 + gradientY * shift) * 255;
      pixels.data[offset + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  return map.toDataURL();
}

function prepareGlassLens(surface) {
  if (!CSS.supports('backdrop-filter', `url("#${filterId}")`)) return;
  if (!document.getElementById(filterId)) {
    const map = displacementImage();
    if (!map) return;
    const svg = svgElement('svg', { width: 0, height: 0, 'aria-hidden': 'true', class: 'printing-lens-definitions' });
    const filter = svgElement('filter', {
      id: filterId, primitiveUnits: 'objectBoundingBox', x: 0, y: 0, width: 1, height: 1,
      'color-interpolation-filters': 'sRGB',
    });
    filter.append(
      svgElement('feImage', { href: map, preserveAspectRatio: 'none', result: 'displacement' }),
      svgElement('feDisplacementMap', {
        in: 'SourceGraphic', in2: 'displacement', scale: '.44', xChannelSelector: 'R', yChannelSelector: 'G',
      }),
    );
    svg.append(filter);
    document.body.append(svg);
  }
  surface.style.setProperty('--detail-glass-optics', `url("#${filterId}")`);
}

const motion = matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
const reducedTransparency = matchMedia('(prefers-reduced-transparency: reduce)');

export function bindGlassPress(control, surface = control, { refraction = true } = {}) {
  control.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || control.getAttribute('aria-disabled') === 'true' ||
        !motion.matches || reducedTransparency.matches) return;
    if (refraction) prepareGlassLens(surface);
    surface.dataset.held = '';
    const controller = new AbortController();
    const releaseOptions = { capture: true, signal: controller.signal };
    function release(end) {
      if (end instanceof PointerEvent && end.pointerId !== event.pointerId) return;
      delete surface.dataset.held;
      controller.abort();
    }
    window.addEventListener('pointerup', release, releaseOptions);
    window.addEventListener('pointercancel', release, releaseOptions);
    window.addEventListener('blur', release, { signal: controller.signal });
  });
}
