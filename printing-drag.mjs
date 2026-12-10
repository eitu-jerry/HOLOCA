import { artwork } from './card-dialog.mjs?v=artwork-resize';

const springDuration = 380;
const springSamples = 24;

export function printingDragDirection(x, y, velocity, width) {
  if (Math.abs(x) < 24 || Math.abs(x) < Math.abs(y) * 1.4) return 0;
  const flick = Math.sign(velocity) === Math.sign(x) && Math.abs(velocity) >= .55;
  if (!flick && Math.abs(x) < Math.min(84, width * .24)) return 0;
  return x < 0 ? 1 : -1;
}

export function springPositions(offset, velocity) {
  // An underdamped spring starting at the release position and velocity.
  const decay = 15;
  const frequency = Math.sqrt(22 ** 2 - decay ** 2);
  const speed = Math.max(-1.6, Math.min(1.6, velocity)) * 1000;
  const positions = Array.from({ length: springSamples }, (_, index) => {
    const time = index / (springSamples - 1) * springDuration / 1000;
    return Math.exp(-decay * time) * (
      offset * Math.cos(frequency * time) +
      (speed + decay * offset) / frequency * Math.sin(frequency * time)
    );
  });
  positions[positions.length - 1] = 0;
  return positions;
}

export function bindPrintingDrag(button, printings, index, onSelect) {
  const frame = button.querySelector('.detail-art-object > .art');
  const stage = document.createElement('span');
  stage.className = 'detail-art-stage';
  frame.before(stage);
  stage.append(frame);
  button.dataset.printingDrag = '';

  const lifecycle = new AbortController();
  const listener = { signal: lifecycle.signal };
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let drag;
  let neighbor;
  let animation;
  let neighborAnimation;
  let suppressClick = false;

  function showNeighbor(next) {
    neighbor?.remove();
    neighbor = next;
    if (!neighbor) return;
    neighbor.classList.add('detail-art-neighbor');
    neighbor.setAttribute('aria-hidden', 'true');
    stage.append(neighbor);
  }

  function stopAnimation() {
    animation?.cancel();
    neighborAnimation?.cancel();
    animation = neighborAnimation = undefined;
    frame.style.removeProperty('translate');
    showNeighbor(null);
  }

  function settle(offset, velocity, gap) {
    const positions = springPositions(offset, velocity);
    const timing = { duration: springDuration, fill: 'backwards' };
    animation = frame.animate(positions.map((position) => ({ translate: `${position}px` })), timing);
    frame.style.removeProperty('translate');
    if (neighbor) {
      neighborAnimation = neighbor.animate(positions.map((position) => ({ translate: `${position + gap}px` })), timing);
    }
    const current = animation;
    current.onfinish = () => {
      if (animation === current) stopAnimation();
    };
  }

  function cancelDrag() {
    const previous = drag;
    drag = undefined;
    delete button.dataset.artworkDragging;
    if (previous?.offset && motion.matches) settle(previous.offset, 0, previous.gap);
    else if (previous?.locked) stopAnimation();
  }

  button.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) {
      cancelDrag();
      return;
    }
    suppressClick = false;
    if (event.button !== 0 || button.getAttribute('aria-expanded') !== 'true') return;
    drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY, offset: 0,
      samples: [[event.timeStamp, event.clientX]],
    };
  }, listener);

  button.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    const x = event.clientX - drag.x;
    const y = event.clientY - drag.y;
    if (!drag.locked) {
      if (Math.abs(x) < 8 || Math.abs(x) < Math.abs(y) * 1.4) return;
      drag.origin = Number.parseFloat(getComputedStyle(frame).translate) || 0;
      drag.width = stage.clientWidth;
      drag.stride = drag.width + 12;
      drag.locked = true;
      suppressClick = true;
      stopAnimation();
      button.dataset.artworkDragging = '';
      button.setPointerCapture(event.pointerId);
    }
    drag.samples = drag.samples.filter(([time]) => time >= event.timeStamp - 85);
    drag.samples.push([event.timeStamp, event.clientX]);
    if (!motion.matches) return;

    const direction = -Math.sign(x);
    const variant = direction && printings[index + direction];
    if (variant !== drag.variant) {
      drag.variant = variant;
      const preview = variant ? artwork(variant, true) : null;
      if (preview?.firstElementChild) preview.firstElementChild.loading = 'eager';
      showNeighbor(preview);
    }
    const requested = x + drag.origin;
    const edgeLimit = 42;
    drag.offset = variant
      ? Math.max(-drag.stride, Math.min(drag.stride, requested))
      : requested * edgeLimit / (edgeLimit + Math.abs(requested));
    drag.gap = direction * drag.stride;
    frame.style.translate = `${drag.offset}px`;
    if (neighbor) neighbor.style.translate = `${drag.offset + drag.gap}px`;
  }, listener);

  button.addEventListener('pointerup', (event) => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.locked) {
      drag = undefined;
      return;
    }
    const [time, x] = drag.samples.find(([sample]) => sample >= event.timeStamp - 85) ??
      [event.timeStamp, event.clientX];
    const velocity = (event.clientX - x) / Math.max(1, event.timeStamp - time);
    const direction = printingDragDirection(event.clientX - drag.x, event.clientY - drag.y, velocity, drag.width);
    const variant = direction && printings[index + direction];
    const { offset, gap, stride } = drag;
    drag = undefined;
    delete button.dataset.artworkDragging;
    if (variant) onSelect(variant, { direction, outgoing: frame, offset, stride, velocity });
    else if (offset && motion.matches) settle(offset, neighbor ? velocity : velocity * .25, gap);
    else stopAnimation();
  }, listener);

  for (const eventName of ['pointercancel', 'lostpointercapture']) {
    button.addEventListener(eventName, (event) => {
      if (drag?.id === event.pointerId) cancelDrag();
    }, listener);
  }
  button.addEventListener('click', (event) => {
    if (!suppressClick || !event.detail) return;
    suppressClick = false;
    event.stopImmediatePropagation();
    event.preventDefault();
  }, { ...listener, capture: true });
  button.addEventListener('pointerleave', () => {
    if (drag && !drag.locked) cancelDrag();
  }, listener);
  window.addEventListener('blur', cancelDrag, listener);
  motion.addEventListener('change', () => {
    if (!motion.matches) stopAnimation();
  }, listener);

  return {
    arrive({ direction, outgoing, offset, stride, velocity }) {
      if (!motion.matches) return;
      showNeighbor(outgoing);
      settle(offset + direction * stride, velocity, -direction * stride);
    },
    dispose() {
      lifecycle.abort();
      stopAnimation();
    },
  };
}
