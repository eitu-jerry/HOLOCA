import { easeOut, motionTiming } from './ui-motion.mjs';

export function bindArtworkResize(content, button, artwork, setExpanded) {
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let animations = [];

  function stop() {
    for (const animation of animations) animation.cancel();
    animations = [];
    delete button.dataset.artworkResizing;
    motion.removeEventListener('change', stop);
  }

  return (expanded, event) => {
    const animate = event.detail > 0 && motion.matches;
    const panels = [...content.querySelectorAll(':scope > .detail-meta, :scope > .effects')];
    const moving = [artwork, ...panels];
    // Read the visible positions before canceling so a second press reverses from the current frame.
    const from = animate ? moving.map((part) => part.getBoundingClientRect()) : [];
    stop();
    if (animate) button.dataset.artworkResizing = '';
    setExpanded(expanded);

    const viewport = content.getBoundingClientRect();
    const target = artwork.getBoundingClientRect();
    if (target.top < viewport.top || target.top >= viewport.bottom) {
      content.scrollTop += target.top - viewport.top;
    }
    if (!animate) return;

    const [artTarget, ...panelTargets] = moving.map((part) => part.getBoundingClientRect());
    const [artStart, ...panelStarts] = from;
    const buttonBox = button.getBoundingClientRect();
    const scaleX = artStart.width / artTarget.width;
    const scaleY = artStart.height / artTarget.height;
    const origin = `${artTarget.left - buttonBox.left}px ${artTarget.top - buttonBox.top}px`;
    const duration = expanded ? motionTiming.artworkExpand : motionTiming.artworkCollapse;
    const timing = { duration, easing: easeOut };
    const card = button.animate([
      { transform: `${translation(artStart, artTarget)} scale(${scaleX}, ${scaleY})`, transformOrigin: origin },
      { transform: 'none', transformOrigin: origin },
    ], timing);
    animations = [card, ...panels.map((panel, index) => panel.animate([
      { transform: translation(panelStarts[index], panelTargets[index]) },
      { transform: 'none' },
    ], timing))];
    const finish = () => { if (animations[0] === card) stop(); };
    card.finished.then(finish, finish);
    motion.addEventListener('change', stop, { once: true });
  };
}

function translation(from, to) {
  return `translate(${from.left - to.left}px, ${from.top - to.top}px)`;
}
