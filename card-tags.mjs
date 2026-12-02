const koreanLabels = {
  '歌': '노래', 'ケモミミ': '케모미미', '絵': '그림', 'シューター': '슈터',
  'トリ': '새', '秘密結社holoX': '비밀결사 holoX', 'お酒': '술',
  'ゲーマーズ': '게이머즈', '料理': '요리', 'ベイビー': '베이비',
  'ハーフエルフ': '하프엘프', '語学': '어학', '海': '바다', 'サマー': '서머',
  "白上'sキャラクター": '시라카미 캐릭터', '魔法': '마법', '食べ物': '음식',
  'ホロウィッチ': '홀로위치', 'Buzzグッズ': 'Buzz 굿즈', 'こよラボ': '코요랩',
  'きのこ': '버섯', "カエラ'sアームズ": '카엘라 암즈',
  'ラミィのお酒': '라미의 술', 'アソビ★まわり隊！': '아소비★마와리타이!',
  Myth: '미스', Promise: '프로미스', Advent: '어드벤트', Justice: '저스티스',
  ReGLOSS: '리글로스', 'FLOW GLOW': '플로우 글로우',
};

function tagKey(value) {
  return value.normalize('NFKC').trim().replace(/^#\s*/, '').toLowerCase();
}

export function buildTagCatalog(cards) {
  const catalog = new Map();
  for (const card of cards) {
    for (const raw of card.tags ?? []) {
      const key = tagKey(raw);
      if (!catalog.has(key)) {
        const label = koreanLabels[raw] ?? raw.replace('期生', '기생');
        const aliases = new Set([raw, label]);
        if (key === '秘密結社holox') aliases.add('비밀결사 홀로엑스');
        catalog.set(key, { key, raw, label, aliases });
      }
    }
  }
  for (const { tags, translations } of cards) {
    const translated = translations.ko?.tags;
    if (!translated || translated.length !== tags?.length) continue;
    tags.forEach((raw, index) => {
      catalog.get(tagKey(raw)).aliases.add(translated[index].replace(/^#\s*/, ''));
    });
  }
  for (const tag of catalog.values()) {
    tag.originalPattern = referencePattern([tag.key]);
    tag.aliasPattern = referencePattern([...tag.aliases].map(tagKey));
  }
  return catalog;
}

function referencePattern(names) {
  const variants = names.map(escapePattern);
  return new RegExp(`#\\s*(?:${variants.join('|')})(?![a-z0-9_]|期生)`, 'u');
}

function escapePattern(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function tagHighlightPattern(catalog) {
  const labels = new Set();
  for (const { aliases } of catalog.values()) {
    for (const label of aliases) {
      labels.add(label);
      labels.add(label.normalize('NFKC'));
    }
  }
  const known = [...labels].filter(Boolean).sort((a, b) => b.length - a.length)
    .map((label) => escapePattern(label).replace(/\s+/g, '\\s+'));
  const particle = '(?:으로|이라는|에서|에게|처럼|[을를이가은는의에와과로도만])';
  const knownPattern = known.length ? `(?:${known.join('|')})(?![a-z0-9_]|期生|기생)(?=${particle}(?![가-힣])|[^가-힣]|$)|` : '';
  const unknown = `[\\p{L}\\p{N}_]+?(?=${particle}?(?:[^\\p{L}\\p{N}_]|$))`;
  return new RegExp(`([#＃][ \\t]*(?:${knownPattern}${unknown}))`, 'iu');
}

export function cardTagRelations(card, catalog, effectLines) {
  const owned = [...new Set((card.tags ?? []).map(tagKey))];
  const japaneseEffects = effectLines(card.translations.ja);
  const effects = japaneseEffects.length ? japaneseEffects : effectLines(card.translations.ko);
  const references = new Set();
  for (const effect of effects) {
    const text = effect.normalize('NFKC').toLowerCase();
    if (!text.includes('#')) continue;
    for (const { key, originalPattern, aliasPattern } of catalog.values()) {
      const pattern = japaneseEffects.length ? originalPattern : aliasPattern;
      if (pattern.test(text)) references.add(key);
    }
  }
  return { owned, referenced: [...references] };
}
