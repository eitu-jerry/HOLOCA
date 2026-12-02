import { translatedField } from './card-data.mjs?v=ririka-kaela-names';
import { tagHighlightPattern } from './card-tags.mjs';
import { translationEnabled } from './translation-view.mjs';
import { effectHighlightParts } from './effect-highlights.mjs';
import { artBonusColors, artBonusPattern } from './korean-card-terms.mjs?v=vivian-name';
import { oshiPowerCosts } from './data/oshi-power-costs.mjs';

const official = 'https://hololive-official-cardgame.com';
export const types = {
  character: '홀로멤', buzzCharacter: 'Buzz 홀로멤', oshiCharacter: '오시 홀로멤',
  supportCheer: '엘', supportEvent: '이벤트', supportEventLimited: '이벤트 (LIMITED)',
  supportFan: '팬', supportItem: '아이템', supportItemLimited: '아이템 (LIMITED)',
  supportMascot: '마스코트', supportTool: '도구', supportStaffLimited: '스태프 (LIMITED)',
  unknown: '기타',
};

const japaneseTypes = {
  character: 'ホロメン', buzzCharacter: 'Buzzホロメン', oshiCharacter: '推しホロメン',
  supportCheer: 'エール', supportEvent: 'イベント', supportEventLimited: 'イベント (LIMITED)',
  supportFan: 'ファン', supportItem: 'アイテム', supportItemLimited: 'アイテム (LIMITED)',
  supportMascot: 'マスコット', supportTool: 'ツール', supportStaffLimited: 'スタッフ (LIMITED)',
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

function effectSection(parent, heading, entries, tagPattern, presentation, original = false) {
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
      if (skill.usage) title.append(element('span', skill.usage, 'oshi-usage'));
    } else if (tone) title.classList.add('ability-label', `ability-label--${tone}`);
    section.append(title);
    if (skill && entries[0]) {
      const name = translationText('p', entries[0], tagPattern, original);
      name.classList.add('oshi-name');
      section.append(name);
    }
    if (skill?.cost != null) {
      const cost = element('p', '', 'oshi-cost');
      cost.append(original ? 'ホロパワー ' : '홀로파워 ', element('strong', `${skill.cost}${original ? '枚' : '장'}`));
      section.append(cost);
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
  parent.append(section);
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
  }
  if (damage != null) {
    const attack = element('span', '', 'art-damage');
    attack.append(element('span', original ? 'ダメージ' : '데미지', 'art-damage-label'), element('strong', damage, 'art-damage-value'));
    stats.append(attack);
  }
  for (const value of bonuses) stats.append(artBonusBadge(value, original));
  if (stats.childElementCount) header.append(stats);
  return header;
}

// The wiki splits these printed names at the first ideographic space, losing the damage too.
// Source: the Japanese official card list, indexed by card number and arts order.
const officialArtCorrections = {
  'hBP08-030': ['以後　お見知りおきを…', '10'],
  'hSD14-004': ['ハイ　フレンズ！', '20'],
  'hBP04-037': ['お？　喧嘩する？', '80'],
  'hBP02-033': ['キミたち～？　船長、かわいい？', '80+'],
  'hBP01-083': ['波だ～！　泳げ～！', '10'],
  'hBP01-088': ['ムーン　ムーン　ムーナだよ！', '10'],
};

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
      for (const [index, segment] of part.text.split(tagPattern).entries()) {
        if (index % 2) {
          target.append(element('mark', segment, 'effect-tag'));
          continue;
        }
        for (const [bonusIndex, value] of segment.split(artBonusPattern).entries()) {
          if (bonusIndex % 2) {
            target.append(artBonusBadge(value, original));
          } else target.append(value);
        }
      }
      if (target !== node) node.append(target);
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
  for (const [key, heading, usage] of oshiSkills) {
    const name = field(ko?.[key]?.name, ja?.[key]?.name, en?.[key]?.name);
    const effect = field(ko?.[key]?.effect, ja?.[key]?.effect, en?.[key]?.effect);
    if (!name && !effect) continue;
    const body = (typeof effect === 'string' ? effect : effect?.text)?.trimStart();
    const timing = body?.match(oshiTiming);
    const description = timing?.index === 0 ? withEntryText(effect, body.slice(timing[0].length).trimStart()) : effect;
    const cost = oshiPowerCosts[card.cardNumber]?.[key];
    sections.push([original ? heading : originalHeadings[heading], [name, description], { skill: true, usage: original ? oshiUsageJa[key] : usage, cost }]);
  }
  sections.push([keywordHeading, ['name', 'effect'].map((part) => field(ko?.keyword?.[part], ja?.keyword?.[part], en?.keyword?.[part])), keywordLabel ? { skill: true } : undefined]);
  const artsCount = original ? Math.max(ja?.arts?.length ?? 0, card.arts?.length ?? 0)
    : Math.max(ko?.arts?.length ?? 0, ja?.arts?.length ?? 0, en?.arts?.length ?? 0, card.arts?.length ?? 0);
  for (let index = 0; index < artsCount; index++) {
    const art = card.arts?.[index];
    const correction = index === 0 && art && art.damage == null ? officialArtCorrections[card.cardNumber] : undefined;
    const name = correction ? field(undefined, correction[0])
      : field(ko?.arts?.[index]?.name, ja?.arts?.[index]?.name, en?.arts?.[index]?.name);
    const effect = field(ko?.arts?.[index]?.effect, ja?.arts?.[index]?.effect, en?.arts?.[index]?.effect);
    const bonuses = (art?.specialTargets ?? []).flatMap((color, targetIndex) => {
      const value = art.specialValues?.[targetIndex];
      return artBonusColors[color] && value != null ? [`[${artBonusColors[color]} +${value}]`] : [];
    });
    const damage = correction?.[1] ?? (art?.damage != null ? `${art.damage}${art.isPlus ? '+' : ''}` : undefined);
    // costCount on the wiki can include special-target icons. costTypes lists only the actual cost.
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
  for (const [heading, lines] of sections) effectSection(details, heading, lines, tagPattern, undefined, original);
  parent.append(details);
}

function dismissOriginalPreview(event) {
  const preview = event.currentTarget.querySelector('.original-translation[data-preview]');
  if (!preview) return;
  event.preventDefault();
  if (preview.contains(document.activeElement)) preview.querySelector('summary').focus();
  preview.open = false;
  delete preview.dataset.preview;
}

export function showCard(dialog, card, translations, tagCatalog) {
  const originalOnly = !translationEnabled();
  const title = dialog.querySelector('#detail-title');
  title.replaceChildren(translationText('span', card.nameEntry));
  const effects = element('div', '', 'effects');
  const metadata = element('p', '', 'card-meta');
  const number = element('span', card.cardNumber);
  number.translate = false;
  const classification = [(originalOnly ? japaneseTypes : types)[card.cardTypeCode], card.rarityCode].filter(Boolean).join(' · ');
  metadata.append(number);
  if (classification) metadata.append(' · ', classification);
  effects.append(metadata);
  const sections = cardSections(card, translations, { original: originalOnly, includeQa: false });
  const questions = qaSections(card, translations, originalOnly);
  const tagPattern = tagHighlightPattern(tagCatalog);
  if (!originalOnly && (card.nameEntry.local || [...sections, ...questions].some(([, lines]) => lines.some((line) => line?.local)))) {
    effects.append(element('p', 'HOLOCA 자체 번역 · 기계 번역을 포함합니다.', 'source-note'));
    const original = element('details', '', 'original-translation');
    const summary = element('summary', '일본어 원문 보기');
    const originalContent = element('div', '', 'original-content');
    summary.addEventListener('pointerenter', (event) => {
      if (event.pointerType !== 'mouse' || original.open) return;
      const anchor = summary.getBoundingClientRect();
      const column = original.getBoundingClientRect();
      const height = document.documentElement.clientHeight;
      const above = anchor.top - 8;
      const below = height - anchor.bottom - 8;
      const openAbove = below < Math.min(352, height * .42) && above > below;
      originalContent.style.setProperty('--preview-left', `${column.left}px`);
      originalContent.style.setProperty('--preview-width', `${column.width}px`);
      originalContent.style.setProperty('--preview-top', `${openAbove ? anchor.top : anchor.bottom}px`);
      originalContent.style.setProperty('--preview-space', `${openAbove ? above : below}px`);
      original.toggleAttribute('data-preview-above', openAbove);
      original.dataset.preview = '';
      original.open = true;
    });
    const leavePreview = ({ relatedTarget }) => {
      if (!Object.hasOwn(original.dataset, 'preview')) return;
      if (summary.contains(relatedTarget) || originalContent.contains(relatedTarget)) return;
      delete original.dataset.preview;
      if (document.activeElement === summary || !original.contains(document.activeElement)) original.open = false;
    };
    summary.addEventListener('pointerleave', leavePreview);
    originalContent.addEventListener('pointerleave', leavePreview);
    summary.addEventListener('click', (event) => {
      if (!Object.hasOwn(original.dataset, 'preview')) return;
      event.preventDefault();
      delete original.dataset.preview;
    });
    dialog.addEventListener('cancel', dismissOriginalPreview);
    originalContent.append(element('p', '미리보기', 'original-preview-label'),
      element('p', card.translations.ja.name, 'original-card-name'));
    for (const [heading, lines, art] of cardSections(card, translations, { original: true, includeQa: false })) effectSection(originalContent, heading, lines, tagPattern, art, true);
    appendQa(originalContent, qaSections(card, translations, true), tagPattern, true);
    original.append(summary, originalContent);
    effects.append(original);
  } else if (!originalOnly && !card.translations.ko?.name) {
    effects.append(element('p', card.translations.ja?.name ? '일본어 원문' : '영어 원문', 'source-note'));
  }
  for (const [heading, lines, art] of sections) effectSection(effects, heading, lines, tagPattern, art, originalOnly);
  appendQa(effects, questions, tagPattern, originalOnly);
  const link = element('a', originalOnly ? '公式カード情報' : '일본어 공식 카드 정보');
  link.href = `${official}/cardlist/?id=${encodeURIComponent(card.id)}`;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  effects.append(link);
  const image = artwork({ ...card, name: title.textContent }, false, originalOnly);
  dialog.querySelector('#detail-content').replaceChildren(image, effects);
  if (!dialog.open) {
    dialog.scrollTop = 0;
    dialog.showModal();
  }
}

