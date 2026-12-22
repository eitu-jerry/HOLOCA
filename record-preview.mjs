import { records, watchRecords } from './record-session.mjs';
import { stats, score, when } from './records-model.mjs';
import { element as el } from './deck-view.mjs';

const preview = document.getElementById('record-preview');
records.addEventListener('change', () => {
  const { total, played } = stats(records.rows);
  preview.replaceChildren(el('p', '참가 ' + played + '회 · ' + score(total)));
  const next = records.rows.filter(r => !r.played && Date.parse(r.startsAt) >= Date.now())
    .sort((a,b) => a.startsAt.localeCompare(b.startsAt))[0];
  const link = el('a', next ? when(next) + ' · ' + next.shop : '참가할 대회 찾기 →');
  link.href = next ? './records.html#' + next.id : './events.html';
  preview.append(link);
});
watchRecords(error => { preview.textContent = error.message; });
