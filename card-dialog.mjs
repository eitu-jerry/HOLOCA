import { cardInventory } from './collection-ui.mjs';
import { selectionButton } from './selection-ui.mjs';
import { analyzeCardEffects, effectLabels } from './card-effects.mjs';
import { traitLabels } from './card-traits.mjs';
import { cardStatistics } from './deck-insights-view.mjs';
import { bindArtworkResize } from './artwork-resize.mjs';
import { previewLabel } from './card-previews.mjs';
import { translatedField } from './card-data.mjs?v=effect-colors';
import { tagHighlightPattern } from './card-tags.mjs';
import { translationEnabled } from './translation-view.mjs';
import { effectHighlightParts } from './effect-highlights.mjs';
import { artBonusColors, artBonusPattern, effectColorParts } from './korean-card-terms.mjs?v=effect-color-phrases';
import { usePrinted, review } from './translation-lookup.mjs';
import { deckCardListHref } from './deck-view.mjs?v=deck-card-filter';

const official = 'https://hololive-official-cardgame.com';
export const types = {
  character: '홀로멤', buzzCharacter: 'Buzz 홀로멤', oshiCharacter: '오시 홀로멤',
  supportCheer: '엘', supportEvent: '이벤트', supportEventLimited: '이벤트 (LIMITED)',
  supportFan: '팬', supportItem: '아이템', supportItemLimited: '아이템 (LIMITED)',
  supportMascot: '마스코트', supportTool: '도구', supportStaff: '스태프', supportStaffLimited: '스태프 (LIMITED)',
  unknown: '기타',
};

const japaneseTypes = {
  character: 'ホロメン', buzzCharacter: 'Buzzホロメン', oshiCharacter: '推しホロメン',
  supportCheer: 'エール', supportEvent: 'イベント', supportEventLimited: 'イベント (LIMITED)',
  supportFan: 'ファン', supportItem: 'アイテム', supportItemLimited: 'アイテム (LIMITED)',
  supportMascot: 'マスコット', supportTool: 'ツール', supportStaff: 'スタッフ', supportStaffLimited: 'スタッフ (LIMITED)',
  unknown: 'その他',
};

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}

export function artwork(card, lazy, original = false) {
  const frame = element('span', '', 'art');
  if (!card.image) {
    frame.textContent = original ? '画像なし' : '이미지 없음';
    return frame;
  }
  const img = element('img');
  img.alt = lazy ? '' : card.name;
  img.width = 250;
  img.height = 350;
  if (lazy) img.loading = 'lazy';
  else img.fetchPriority = 'high';
  img.addEventListener('error', () => { frame.textContent = original ? '画像を読み込めませんでした' : '이미지 로드 실패'; }, { once: true });
  img.src = card.image;
  frame.append(img);
  return frame;
}

function effectSection(heading, entries, tagPattern, presentation, original = false) {
  const skill = presentation?.skill ? presentation : undefined;
  const art = skill ? undefined : presentation;
  const lines = entries.slice(skill ? 1 : art ? 2 : 0).filter(Boolean);
  if (!lines.length && !art && !entries[0]) return;
  const section = element('div', '', 'effect-section');
  if (art) {
    section.append(artHeader(heading, entries[0], art, tagPattern, original));
  } else {
    const title = element('h3', heading);
    const tone = abilityTones.get(heading);
    if (skill) {
      title.classList.add('oshi-heading');
      title.replaceChildren(element('span', heading, `ability-label ability-label--${tone}`));
    } else if (tone) title.classList.add('ability-label', `ability-label--${tone}`);
    section.append(title);
    if (skill && entries[0]) {
      const name = translationText('p', entries[0], tagPattern, original);
      name.classList.add('oshi-name');
      section.append(name);
    }
    if (skill?.usage || skill?.cost != null) {
      const stats = element('div', '', 'oshi-stats');
      if (skill.usage) stats.append(element('span', skill.usage, 'oshi-usage'));
      if (skill.cost != null) {
        const cost = element('p', '', 'oshi-cost');
        cost.append(original ? 'ホロパワー ' : '홀로파워 ', element('strong', `${skill.cost}${original ? '枚' : '장'}`));
        stats.append(cost);
      }
      section.append(stats);
    }
  }
  for (const line of lines) {
    const text = typeof line === 'string' ? line : line.text;
    const rule = text.match(/^[ \t]*(LIMITED[ \t]*[:：]|[［\[]LIMITED[］\]])[ \t]*([^\s\r\n][^\r\n]*)/imu);
    if (!rule) {
      section.append(translationText('p', line, tagPattern, original));
      continue;
    }
    const append = (value, ruleLabel) => {
      const trimmed = value.trim();
      if (!trimmed) return;
      const paragraph = translationText('p', typeof line === 'string' ? trimmed : { ...line, text: trimmed }, tagPattern, original);
      if (ruleLabel) {
        paragraph.classList.add('limited-rule');
        paragraph.prepend(element('span', ruleLabel, 'limited-label'), ' ');
      }
      section.append(paragraph);
    };
    append(text.slice(0, rule.index));
    append(rule[2], rule[1]);
    append(text.slice(rule.index + rule[0].length));
  }
  return section;
}

const anyCheer = 'any';
const cheerLabels = { ...artBonusColors, [anyCheer]: '아무 색' };
const japaneseCheer = { 白: 'white', 緑: 'green', 赤: 'red', 青: 'blue', 紫: 'purple', 黄: 'yellow', '◇': anyCheer };

const artBonusColorCodes = new Map(Object.entries(artBonusColors).map(([code, label]) => [label, code]));

function artBonusBadge(value, original) {
  const [label, damage] = value.slice(1, -1).split(' ');
  const color = artBonusColorCodes.get(label);
  const displayedLabel = original ? Object.keys(japaneseCheer).find(key => japaneseCheer[key] === color) : label;
  const badge = element('span', `[${displayedLabel} ${damage}]`, 'art-bonus');
  const description = original ? `${displayedLabel}のホロメンへのダメージ ${damage}` : `${label} 홀로멤에게 주는 데미지 ${damage}`;
  badge.tabIndex = 0;
  badge.setAttribute('aria-label', description);
  const tooltip = element('span', description, 'art-bonus-tooltip');
  tooltip.setAttribute('aria-hidden', 'true');
  badge.append(tooltip);
  if (color) badge.dataset.color = color;
  return badge;
}

function artHeader(heading, name, { costs, damage, bonuses }, tagPattern, original) {
  const header = element('div', '', 'art-header');
  const title = element('h3', '', 'art-title');
  title.append(element('span', heading, 'ability-label ability-label--arts'));
  if (name) title.append(translationText('span', name, tagPattern, original));
  header.append(title);

  const stats = element('div', '', 'art-stats');
  let costDetails;
  if (costs?.length) {
    const icons = element('span', '', 'art-cost');
    const labels = costs.map(color => original
      ? (color === anyCheer ? '色指定なし' : Object.keys(japaneseCheer).find(key => japaneseCheer[key] === color) ?? '色不明')
      : cheerLabels[color] ?? '색 미확인');
    icons.setAttribute('role', 'img');
    icons.setAttribute('aria-label', original ? `必要なエール ${costs.length}枚（${labels.join('、')}）` : `필요한 엘 ${costs.length}장 (${labels.join(', ')})`);
    icons.title = icons.getAttribute('aria-label');
    for (const color of costs) {
      const icon = element('span', color === anyCheer ? '◇' : '', 'cheer-icon');
      icon.dataset.color = color;
      icon.setAttribute('aria-hidden', 'true');
      icons.append(icon);
    }
    stats.append(icons);
    costDetails = element('details', '', 'art-cost-details');
    costDetails.append(element('summary', original ? 'エールの色' : '엘 색상'),
      element('p', labels.join(original ? '、' : ', ')));
  }
  if (damage != null) {
    const attack = element('span', '', 'art-damage');
    attack.append(element('span', original ? 'ダメージ' : '데미지', 'art-damage-label'), element('strong', damage, 'art-damage-value'));
    stats.append(attack);
  }
  for (const value of bonuses) stats.append(artBonusBadge(value, original));
  if (costDetails) stats.append(costDetails);
  if (stats.childElementCount) header.append(stats);
  return header;
}

function artSection(name, effect, costs, damage, bonuses, original) {
  const damageText = damage != null ? [`데미지 ${damage}`, ...bonuses].join(' ') : bonuses.join(' ');
  return [original ? 'アーツ' : '아츠', [name, damageText, effect], { costs, damage, bonuses }];
}

const officialArtHeader = /^((?:［[白緑赤青紫黄◇]］)+)(.+)　(\d+[+＋±]?)((?:［[白緑赤青紫黄][+＋]\d+］)*)$/u;
const translatedArtHeader = /^(?:[［\[][^［\[］\]\r\n]+[］\]][ \t　]*)+(.+?)\s*\d+[+＋±]?(?:\s*[［\[][^［\[］\]\r\n]+[］\]])*\s*$/u;

function officialArtSection(text, entry, original) {
  const [first, ...effectLines] = text.split('\n');
  const header = first.match(officialArtHeader);
  if (!header) return null;
  const [, costText, originalName, damage, bonusText] = header;
  const costs = [...costText.matchAll(/［(.)］/gu)].map(([, color]) => japaneseCheer[color]);
  const bonuses = [...bonusText.matchAll(/［(.)(?:\+|＋)(\d+)］/gu)]
    .map(([, color, value]) => `[${artBonusColors[japaneseCheer[color]]} +${value}]`);
  if (entry?.local) {
    const [translatedFirst, ...translatedEffects] = entry.text.split('\n');
    const translatedTitle = translatedFirst.match(translatedArtHeader)?.[1]?.trim();
    if (translatedTitle) {
      const effect = translatedEffects.join('\n').trim();
      return artSection({ ...entry, text: translatedTitle }, effect && { ...entry, text: effect }, costs, damage, bonuses, original);
    }
  }
  return artSection(originalName, entry?.local ? entry : effectLines.join('\n'), costs, damage, bonuses, original);
}

export function translationText(tag, entry, tagPattern, original = false) {
  const text = typeof entry === 'string' ? entry : entry.text;
  const node = element(tag);
  if (tagPattern) {
    for (const part of effectHighlightParts(text)) {
      const target = part.kind ? element('span', '', `effect-action effect-action-${part.kind}`) : node;
      let hasColorHighlight = false;
      for (const [index, segment] of part.text.split(tagPattern).entries()) {
        if (index % 2) {
          target.append(element('mark', segment, 'effect-tag'));
          continue;
        }
        for (const [bonusIndex, value] of segment.split(artBonusPattern).entries()) {
          if (bonusIndex % 2) {
            target.append(artBonusBadge(value, original));
            continue;
          }
          for (const colorPart of effectColorParts(value, original)) {
            if (!colorPart.color) {
              target.append(colorPart.text);
              continue;
            }
            const label = element('span', colorPart.text, 'effect-color');
            label.dataset.color = colorPart.color;
            target.append(label);
            hasColorHighlight = true;
          }
        }
      }
      if (target !== node) {
        if (hasColorHighlight) node.append(...target.childNodes);
        else node.append(target);
      }
    }
  } else {
    node.textContent = text;
  }
  return node;
}

const originalHeadings = {
  '推しステージスキル': '오시 스테이지 스킬', '推しスキル': '오시 스킬',
  'SP推しスキル': 'SP 오시 스킬', 'キーワード': '키워드', 'アーツ': '아츠', 'エクストラ': '기타',
};
const keywordLabels = {
  bloom_effect: ['블룸 이펙트', 'ブルームエフェクト'],
  collab_effect: ['콜라보 이펙트', 'コラボエフェクト'],
  gift: ['기프트', 'ギフト'],
};
const abilityTones = new Map([
  ['推しスキル', 'oshi'],
  ['SP推しスキル', 'sp-oshi'],
  ['推しステージスキル', 'stage'],
].flatMap(([label, tone]) => [[label, tone], [originalHeadings[label], tone]])
  .concat(Object.entries(keywordLabels).flatMap(([tone, labels]) => labels.map(label => [label, tone]))));
const keywordPrefix = /^[［\[](ブルームエフェクト|コラボエフェクト|ギフト|블룸 이펙트|콜라보 이펙트|기프트|선물)[］\]][ \t]*/u;
const oshiTiming = /[［\[]\s*(?:(?:턴|게임)\s*(?:에|당)\s*1\s*(?:회|번)|ターンに1回|ゲームに1回|once per (?:turn|game))\s*[］\]]/iu;
const oshiPowerPrefix = /^[［\[]\s*(?:ホロパワー|홀로\s*파워)\s*[:：]\s*[-−]\s*([0-9]+|X)\s*[］\]]\s*/iu;
const oshiUsageJa = { oshiSkill: 'ターンに1回', spOshiSkill: 'ゲームに1回' };
const oshiSkills = [
  ['oshiSkill', '推しスキル', '턴에 1회'],
  ['spOshiSkill', 'SP推しスキル', '게임에 1회'],
];

function withEntryText(entry, text) {
  return typeof entry === 'string' ? text : { ...entry, text };
}

function officialOshiSection(text, entry, label, usage) {
  const power = text.match(oshiPowerPrefix);
  const displayed = typeof entry === 'string' ? entry : entry.text;
  const body = displayed.replace(oshiPowerPrefix, '');
  const timing = body.match(oshiTiming);
  if (!power || !timing) return null;
  const name = withEntryText(entry, body.slice(0, timing.index).trim());
  const effect = withEntryText(entry, body.slice(timing.index + timing[0].length).trim());
  return [label, [name, effect], { skill: true, usage, cost: power[1] }];
}

function officialStageSection(text, entry, label, original) {
  const displayed = typeof entry === 'string' ? entry : entry.text;
  const timing = displayed.match(oshiTiming);
  // The supplemental snapshot flattens the title and effect into one string.
  const boundary = timing?.index ?? displayed.search(/\n|(?=自分の)|\s+(?=자신[의이])/u);
  if (boundary <= 0) return null;
  const name = withEntryText(entry, displayed.slice(0, boundary).trim());
  const effect = withEntryText(entry, displayed.slice(boundary + (timing?.[0].length ?? 0)).trim());
  const usage = oshiTiming.test(text) ? (original ? oshiUsageJa.oshiSkill : '턴에 1회') : undefined;
  return [label, [name, effect], { skill: true, usage }];
}

function withoutKeywordPrefix(field) {
  if (typeof field === 'string') return field.replace(keywordPrefix, '');
  return field && { ...field, text: field.text.replace(keywordPrefix, '') };
}

export function cardSections(card, translations, { original = false, includeQa = true } = {}) {
  const { ko, ja, en } = card.translations;
  const field = (k, j, e) => original ? j : translatedField(translations, k, j, e);
  const sections = [[original ? '能力テキスト' : '효과', [field(ko?.abilityText, ja?.abilityText, en?.abilityText)]]];
  const keywordLabel = keywordLabels[card.keyword?.typeCode]?.[original ? 1 : 0];
  const keywordHeading = keywordLabel ?? (original ? 'キーワード' : '키워드');
  const composite = item => !original && usePrinted(item, translations) && field(undefined, item.printed);
  if (ja?.stageSkill) {
    const stage = ja.stageSkill;
    const label = original ? '推しステージスキル' : '오시 스테이지 스킬';
    const line = composite(stage);
    sections.push(line ? officialStageSection(stage.printed, line, label, original) ?? [label, [line]]
      : [label, [field(undefined, stage.name), field(undefined, stage.effect)], { skill: true }]);
  }
  for (const [key, heading, usage] of oshiSkills) {
    const item = ja?.[key];
    const line = composite(item);
    if (line) {
      const label = originalHeadings[heading];
      sections.push(officialOshiSection(item.printed, line, label, usage) ?? [label, [line]]);
      continue;
    }
    const name = field(ko?.[key]?.name, ja?.[key]?.name, en?.[key]?.name);
    const effect = field(ko?.[key]?.effect, ja?.[key]?.effect, en?.[key]?.effect);
    if (!name && !effect) continue;
    const body = (typeof effect === 'string' ? effect : effect?.text)?.trimStart();
    const timing = body?.match(oshiTiming);
    const description = timing?.index === 0 ? withEntryText(effect, body.slice(timing[0].length).trimStart()) : effect;
    const cost = item?.cost;
    sections.push([original ? heading : originalHeadings[heading], [name, description], { skill: true, usage: original ? oshiUsageJa[key] : usage, cost }]);
  }
  const keywordLine = composite(ja?.keyword);
  if (keywordLine) {
    const entry = withoutKeywordPrefix(keywordLine);
    const [name, ...body] = entry.text.split('\n');
    sections.push([keywordHeading, [withEntryText(entry, name), withEntryText(entry, body.join('\n'))], { skill: true }]);
  } else sections.push([keywordHeading, ['name', 'effect'].map((part) => field(ko?.keyword?.[part], ja?.keyword?.[part], en?.keyword?.[part])), keywordLabel ? { skill: true } : undefined]);
  const artsCount = original ? Math.max(ja?.arts?.length ?? 0, card.arts?.length ?? 0)
    : Math.max(ko?.arts?.length ?? 0, ja?.arts?.length ?? 0, en?.arts?.length ?? 0, card.arts?.length ?? 0);
  for (let index = 0; index < artsCount; index++) {
    const art = card.arts?.[index];
    const item = ja?.arts?.[index];
    const line = composite(item);
    if (line) {
      const section = officialArtSection(item.printed, line, original);
      if (section) {
        sections.push(section);
        continue;
      }
    }
    const name = field(ko?.arts?.[index]?.name, item?.name, en?.arts?.[index]?.name);
    const effect = field(ko?.arts?.[index]?.effect, ja?.arts?.[index]?.effect, en?.arts?.[index]?.effect);
    const bonuses = (art?.specialTargets ?? []).flatMap((color, targetIndex) => {
      const value = art.specialValues?.[targetIndex];
      return artBonusColors[color] && value != null ? [`[${artBonusColors[color]} +${value}]`] : [];
    });
    const damage = art?.damage != null ? `${art.damage}${art.damageSign ?? (art.isPlus ? '+' : '')}` : undefined;
    const costs = art?.costTypes?.map(color => color == null || color === 'null' ? anyCheer : color);
    sections.push(artSection(name, effect, costs, damage, bonuses, original));
  }
  sections.push([original ? 'エクストラ' : '기타', [field(ko?.extra, ja?.extra, en?.extra)]]);
  for (const [heading, text] of ja?.originalSections ?? []) {
    const line = field(undefined, text);
    if (heading === '推しステージスキル') {
      const skill = officialStageSection(text, line, original ? heading : originalHeadings[heading], original);
      if (skill) {
        sections.push(skill);
        continue;
      }
    }
    const oshi = oshiSkills.find(([, label]) => label === heading);
    if (oshi) {
      const skill = officialOshiSection(text, line, original ? heading : originalHeadings[heading], original ? oshiUsageJa[oshi[0]] : oshi[2]);
      if (skill) {
        sections.push(skill);
        continue;
      }
    }
    if (heading === 'アーツ') {
      const art = officialArtSection(text, line, original);
      if (art) {
        sections.push(art);
        continue;
      }
    }
    const prefix = heading === 'キーワード' ? text.match(keywordPrefix)?.[1] : undefined;
    const keyword = prefix && Object.values(keywordLabels).find((labels) => labels[1] === prefix);
    const label = keyword?.[original ? 1 : 0] ?? (original ? (heading === '능력' ? '能力テキスト' : heading) : originalHeadings[heading] ?? heading);
    if (keyword) {
      const entry = withoutKeywordPrefix(line);
      const body = typeof entry === 'string' ? entry : entry.text;
      const boundary = body.indexOf('\n');
      if (boundary > 0) {
        sections.push([label, [
          withEntryText(entry, body.slice(0, boundary).trim()),
          withEntryText(entry, body.slice(boundary + 1).trim()),
        ], { skill: true }]);
        continue;
      }
      sections.push([label, [entry]]);
      continue;
    }
    sections.push([label, [line]]);
  }
  return includeQa ? sections.concat(qaSections(card, translations, original)) : sections;
}

function qaSections(card, translations, original) {
  const { ko, ja } = card.translations;
  const field = (k, j) => original ? j : translatedField(translations, k, j);
  const koreanQa = new Map((ko?.qa_items ?? []).map((qa) => [qa.title, qa]));
  const japaneseQa = new Map((ja?.qa_items ?? []).map((qa) => [qa.title, qa]));
  const titles = original ? japaneseQa.keys() : new Set([...koreanQa.keys(), ...japaneseQa.keys()]);
  return [...titles].map((title) => {
    const k = koreanQa.get(title);
    const j = japaneseQa.get(title);
    return [title || 'Q&A', [field(k?.question, j?.question), field(k?.answer, j?.answer)].filter(Boolean)];
  }).filter(([, lines]) => lines.length);
}

function appendQa(parent, sections, tagPattern, original = false) {
  if (!sections.length) return;
  const details = element('details', '', 'card-qa');
  details.append(element('summary', 'Q&A'));
  for (const [heading, lines] of sections) {
    const section = effectSection(heading, lines, tagPattern, undefined, original);
    if (section) details.append(section);
  }
  parent.append(details);
}

function originalSectionKey(heading) {
  if (heading === '能力テキスト') return '효과';
  return abilityTones.get(heading) ?? originalHeadings[heading] ?? heading;
}

function categoryLinks(kinds, isTrait = false) {
  const key = isTrait ? 'trait' : 'effect';
  const labels = isTrait ? traitLabels : effectLabels;
  const links = element('div', '', isTrait ? 'trait-categories' : 'effect-categories');
  links.setAttribute('role', 'group');
  links.setAttribute('aria-label', isTrait ? '기본 특성별 카드 찾기' : '효과별 카드 찾기');
  for (const kind of new Set(kinds)) {
    const link = element('a', labels[kind]);
    link.dataset[key] = kind;
    link.href = './index.html?' + key + '=' + encodeURIComponent(kind);
    if (document.body.classList.contains('builder-page')) {
      link.target = '_blank';
      link.rel = 'noopener';
    }
    links.append(link);
  }
  return links;
}

function appendEffects(parent, card, translations, sections, questions, tagPattern, originalOnly, hasLocal) {
  const japaneseEffects = hasLocal
    ? cardSections(card, translations, { original: true, includeQa: false }) : [];
  const matches = new Map();
  for (const [heading, lines, art] of japaneseEffects) {
    const section = effectSection(heading, lines, tagPattern, art, true);
    if (!section) continue;
    section.lang = 'ja';
    const key = originalSectionKey(heading);
    const candidates = matches.get(key) ?? [];
    candidates.push(section);
    matches.set(key, candidates);
  }
  const profile = analyzeCardEffects(card);
  const sources = { '효과':'ability', '능력':'ability', '기타':'extra', '아츠':'art', '키워드':'keyword' };
  let artIndex = 0;
  const effects = sections.flatMap(([heading, lines, art]) => {
    const section = effectSection(heading, lines, tagPattern, art, originalOnly);
    if (!section) return [];
    const key = originalSectionKey(heading);
    const source = sources[key] ?? key;
    const index = source === 'art' ? artIndex++ : undefined;
    const ability = profile.effects.find(e => e.source === source && e.index === index);
    if (ability?.actions.length) {
      section.append(categoryLinks(ability.actions.map(action => action.kind)));
    }
    return [[key,section]];
  });
  if (profile.traits.length) {
    const extra = effects.find(([key]) => key === '기타')?.[1];
    const section = extra ?? element('div', '', 'effect-section');
    const heading = originalOnly ? '基本特性' : '기본 특성';
    if (extra) section.querySelector('h3').textContent = heading;
    else {
      section.append(element('h3', heading));
      effects.push(['기타', section]);
    }
    section.append(categoryLinks(profile.traits, true));
  }
  const counts = new Map();
  for (const [key] of effects) counts.set(key, (counts.get(key) ?? 0) + 1);
  const paired = new Set([...counts].filter(([key, count]) => matches.get(key)?.length === count).map(([key]) => key));
  for (const [key, effect] of effects) {
    if (paired.has(key)) {
      const original = element('details', '', 'original-translation');
      original.append(element('summary', '일본어 원문'), matches.get(key).shift());
      effect.append(original);
    }
    parent.append(effect);
  }
  appendQa(parent, questions, tagPattern, originalOnly);
  if (!hasLocal) return;
  const remainder = element('details', '', 'original-translation');
  for (const candidates of matches.values()) remainder.append(...candidates);
  appendQa(remainder, qaSections(card, translations, true), tagPattern, true);
  if (remainder.childElementCount) {
    remainder.prepend(element('summary', '일본어 원문 · 기타'));
    parent.append(remainder);
  }
}

export function clearCardDetailPresentation(dialog) {
  dialog.querySelector('.detail-window-art')?.remove();
  dialog.querySelector('#detail-content').classList.remove('detail-ready', 'artwork-expanded');
}

function showDetailArtwork(dialog, card, name, originalOnly, initiallyExpanded) {
  const frame = artwork({ ...card, name }, false, originalOnly);
  if (!card.image) return frame;

  const windowArt = element('span', '', 'detail-window-art');
  windowArt.setAttribute('aria-hidden', 'true');
  const image = element('img');
  image.alt = '';
  image.src = card.image;
  image.addEventListener('error', () => windowArt.remove(), { once: true });
  windowArt.append(image);
  dialog.prepend(windowArt);

  const enlarge = originalOnly ? '画像を拡大' : '카드 이미지 확대';
  const shrink = originalOnly ? '画像を縮小' : '카드 이미지 축소';
  const toggle = element('button', '', 'detail-art-toggle');
  toggle.type = 'button';
  toggle.dataset.rarity = card.rarityCode?.trim().toUpperCase() ?? '';
  const hasFoil = toggle.dataset.rarity && toggle.dataset.rarity !== 'C' && toggle.dataset.rarity !== 'U';
  const object = element('span', '', 'detail-art-object');
  const hint = element('span', originalOnly ? '拡大' : '확대', 'detail-art-hint');
  hint.setAttribute('aria-hidden', 'true');
  object.append(frame, hint);
  toggle.append(object);

  function resetTilt() {
    toggle.removeAttribute('data-tilting');
    toggle.style.removeProperty('--card-pointer-x');
    toggle.style.removeProperty('--card-pointer-y');
  }

  const canTilt = matchMedia('(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)');
  const touchFoil = matchMedia('(pointer: coarse) and (prefers-reduced-motion: no-preference)');
  toggle.addEventListener('pointerenter', (event) => {
    if (hasFoil && canTilt.matches && (event.pointerType === 'mouse' || event.pointerType === 'pen')) {
      toggle.dataset.foilPlaying = 'hover';
    }
  });
  toggle.addEventListener('pointermove', (event) => {
    if (!canTilt.matches || toggle.hasAttribute('data-artwork-resizing') ||
        (event.pointerType !== 'mouse' && event.pointerType !== 'pen')) return;
    const { left, top, width, height } = toggle.getBoundingClientRect();
    if (!width || !height) return;
    const x = Math.max(-1, Math.min(1, (event.clientX - left) * 2 / width - 1));
    const y = Math.max(-1, Math.min(1, (event.clientY - top) * 2 / height - 1));
    toggle.style.setProperty('--card-pointer-x', x);
    toggle.style.setProperty('--card-pointer-y', y);
    toggle.setAttribute('data-tilting', '');
  });
  function finishHover() {
    resetTilt();
    if (toggle.dataset.foilPlaying === 'hover') delete toggle.dataset.foilPlaying;
  }
  toggle.addEventListener('pointerleave', finishHover);
  toggle.addEventListener('pointercancel', finishHover);
  const content = dialog.querySelector('#detail-content');
  function setExpanded(expanded) {
    content.classList.toggle('artwork-expanded', expanded);
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? shrink : enlarge);
    hint.textContent = expanded ? (originalOnly ? '縮小' : '축소') : (originalOnly ? '拡大' : '확대');
  }
  setExpanded(initiallyExpanded);
  const resize = bindArtworkResize(content, toggle, object, setExpanded);
  toggle.addEventListener('click', (event) => {
    const expanded = !content.classList.contains('artwork-expanded');
    resize(expanded, event);
    resetTilt();
    if (hasFoil && touchFoil.matches && event.detail > 0) {
      if (expanded) toggle.dataset.foilPlaying = 'touch';
      else delete toggle.dataset.foilPlaying;
    }
  });
  return toggle;
}

export function showCard(dialog, card, translations, tagCatalog, { expanded = false, getCard } = {}) {
  const originalOnly = !translationEnabled();
  const title = dialog.querySelector('#detail-title');
  title.replaceChildren(translationText('span', originalOnly ? card.translations.ja?.name || card.nameEntry : card.nameEntry));
  const effects = element('div', '', 'effects');
  const meta = element('div', '', 'detail-meta');
  const metadata = element('p', '', 'card-meta');
  const number = element('span', card.cardNumber, 'detail-card-number');
  number.translate = false;
  const classification = [(originalOnly ? japaneseTypes : types)[card.cardTypeCode], card.rarityCode].filter(Boolean).join(' · ');
  metadata.append(number);
  if (classification) metadata.append(element('span', classification, 'detail-card-class'));
  meta.append(metadata);
  const availability = previewLabel(card);
  if (availability) meta.append(element('p', availability, 'source-note'));
  if (card.preview?.dataSourceUrl && !card.officialPrinting) {
    const source = element('a', '선공개 데이터 출처');
    source.href = card.preview.dataSourceUrl;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    meta.append(source);
  }
  const sections = cardSections(card, translations, { original: originalOnly, includeQa: false });
  const questions = qaSections(card, translations, originalOnly);
  const tagPattern = tagHighlightPattern(tagCatalog);
  const hasLocal = !originalOnly && (card.nameEntry.local ||
    [...sections, ...questions].some(([, lines]) => lines.some((line) => line?.local)));
  if (!originalOnly && translations.unavailable) {
    meta.append(element('p', '번역 파일 로드 실패 · 일본어 원문 표시', 'source-note'));
  } else if (!originalOnly && card.translations.ja && review(card, translations).some(row => ['missing', 'collision'].includes(row.status))) {
    meta.append(element('p', '미번역 문구는 일본어 원문으로 표시합니다.', 'source-note'));
  }
  if (hasLocal) {
    meta.append(element('p', 'HOLOCA 자체 번역 · 기계 번역 포함', 'source-note'));
  } else if (!originalOnly && !card.translations.ko?.name) {
    meta.append(element('p', card.translations.ja?.name ? '일본어 원문' : '영어 원문', 'source-note'));
  }
  appendEffects(effects, card, translations, sections, questions, tagPattern, originalOnly, hasLocal);
  const actions = element('div', '', 'detail-actions');
  if (card.cardNumber) actions.append(selectionButton('card:' + card.cardNumber, card.cardNumber + ' 즐겨찾기', '즐겨찾기'));
  if (card.cardTypeCode === 'oshiCharacter' && card.translations.ja?.name)
    actions.append(selectionButton('oshi:' + card.translations.ja.name, card.name + ' 내 오시', '내 오시'));
  for (const [selector, label] of [['.original-translation', '일본어 원문'], ['.card-qa', 'Q&A']]) {
    const details = effects.querySelector(selector);
    if (!details) continue;
    const jump = element('button', label, 'secondary');
    jump.type = 'button';
    jump.addEventListener('click', () => {
      details.open = true;
      const enclosingDetails = details.parentElement.closest('details');
      if (enclosingDetails) enclosingDetails.open = true;
      details.querySelector('summary').focus({ preventScroll: true });
      details.scrollIntoView({ block: 'start' });
    });
    actions.append(jump);
  }
  if (card.cardNumber) {
    const deckLink = element('a', originalOnly ? 'このカードを採用した大会デッキ' : '이 카드를 채용한 대회 덱', 'secondary detail-deck-link');
    deckLink.href = deckCardListHref(card.cardNumber);
    actions.append(deckLink);
    if (getCard) effects.append(cardStatistics(card.cardNumber, getCard));
  }
  if (actions.childElementCount) meta.append(actions);
  if (card.cardNumber) meta.append(cardInventory(card));
  const link = element('a', originalOnly ? '公式カード情報' : '일본어 공식 카드 정보');
  link.href = `${official}/cardlist/?id=${encodeURIComponent(card.id)}`;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  if (card.id) effects.append(link);
  if (card.preview?.sourceUrl) {
    const reveal = element('a', '공식 선공개 출처');
    reveal.href = card.preview.sourceUrl;
    reveal.target = '_blank';
    reveal.rel = 'noopener noreferrer';
    effects.append(reveal);
  }
  clearCardDetailPresentation(dialog);
  const image = showDetailArtwork(dialog, card, title.textContent, originalOnly, expanded);
  const content = dialog.querySelector('#detail-content');
  content.classList.add('detail-ready');
  content.replaceChildren(image, meta, effects);
  if (!dialog.open) {
    content.scrollTop = 0;
    dialog.showModal();
  }
}

