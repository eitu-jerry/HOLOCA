import { artwork } from './card-dialog.mjs?v=artwork-resize';
import { element } from './deck-view.mjs?v=card-adoption';
import { bindGlassPress } from './printing-lens.mjs?v=detail-controls';

export function printingComparison(card, printings, labelPrinting) {
  const seen = new Set();
  const options = printings.filter((printing) => {
    if (!printing.image || seen.has(printing.image)) return false;
    seen.add(printing.image);
    return true;
  });
  if (options.length < 2) return null;

  const comparison = element('details', '', 'detail-printing-compare');
  comparison.append(element('summary', '인쇄판 비교'));
  comparison.addEventListener('toggle', () => {
    if (!comparison.open || comparison.childElementCount > 1) return;

    const current = Math.max(0, options.findIndex((printing) => printing.image === card.image));
    const selected = [current, (current + 1) % options.length];
    const controls = element('div', '', 'printing-compare-controls');
    const images = element('div', '', 'printing-compare-images');
    function imageFor(index) {
      const frame = artwork(options[index], true);
      frame.querySelector('img').alt = labelPrinting(options[index]);
      return frame;
    }

    const selectors = ['왼쪽 인쇄판', '오른쪽 인쇄판'].map((side, index) => {
      const select = element('select');
      select.append(...options.map((printing, option) => new Option(labelPrinting(printing, true), option)));
      select.value = selected[index];
      select.addEventListener('change', () => {
        const other = 1 - index;
        const next = Number(select.value);
        if (selected[other] === next) {
          selected[other] = selected[index];
          selectors[other].value = selected[other];
          images.children[other].replaceWith(imageFor(selected[other]));
        }
        selected[index] = next;
        images.children[index].replaceWith(imageFor(next));
      });
      const label = element('label', side);
      label.append(select);
      controls.append(label);
      return select;
    });

    const divider = element('span', '', 'printing-compare-divider');
    divider.setAttribute('aria-hidden', 'true');
    const thumb = element('span', '↔', 'printing-compare-thumb');
    thumb.setAttribute('aria-hidden', 'true');
    const range = element('input', '', 'printing-compare-range');
    range.type = 'range';
    range.min = 0;
    range.max = 100;
    range.value = 50;
    range.setAttribute('aria-label', '인쇄판 비교 경계');
    function updateDivider() {
      images.style.setProperty('--printing-split', `${range.value}%`);
      range.setAttribute('aria-valuetext', `왼쪽 인쇄판 ${range.value}% 표시`);
    }
    range.addEventListener('input', updateDivider);
    bindGlassPress(range, thumb);
    updateDivider();
    images.append(...selected.map(imageFor), divider, thumb, range);
    comparison.append(controls, images);
  });
  return comparison;
}
