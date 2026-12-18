import { cardTraits, extraTrait } from './card-traits.mjs';

// Classification is derived from the printed Japanese abilities, independently of deck usage.
export const effectGroups = {
  '패와 덱': {
    draw: '드로우', search: '덱 검색', look: '덱 위·아래 확인', recover: '아카이브 회수',
    handReset: '패 교체·정리', recycle: '덱으로 회수', mill: '덱에서 아카이브', discard: '패 아카이브', reveal: '덱 공개', keep: '공개 카드 확보',
  },
  '스테이지': {
    deploy: '홀로멤 전개', bloom: '블룸 지원', switch: '교대·위치 이동', ready: '액티브·휴식 방지',
    attach: '서포트 장착', return: '스테이지에서 회수', extraSlot: '추가 장착',
  },
  '엘과 홀로파워': {
    cheerGain: '엘 공급', cheerMove: '엘 재배치', cheerColor: '엘 색상·매수 변환',
    discount: '비용 감소', power: '홀로파워 충전', powerMove: '홀로파워 이동', cheerLoss: '엘 아카이브',
  },
  '공격과 방어': {
    boost: '아츠 강화', specialDamage: '특수 데미지', target: '공격 대상 확대', repeat: '추가 아츠',
    life: '상대 라이프 감소', heal: 'HP 회복', hp: 'HP 증가', guard: '피해 경감·방지',
    piercing: '피해 경감 무시', protectLife: '라이프 보호', restrict: '공격 대상 제한', hpSet: '남은 HP 변경',
  },
  '견제와 기타': {
    weaken: '아츠 약화', remove: '상대 카드 제거', rest: '휴식·행동 제한', disrupt: '상대 패 개입',
    dice: '주사위', copy: '다른 능력 사용', identity: '색상·블룸 단계 변경',
    extraUse: '추가 턴·스텝·LIMITED', surcharge: '비용 증가', substitute: '비용 대체',
    artLimit: '아츠 사용 조건', lifeMove: '라이프 이동', lifeLoss: '내 라이프 감소',
  },
};
export const effectLabels = Object.assign({}, ...Object.values(effectGroups));

export function populateEffectFilter(select, selected = '') {
  for (const [label, options] of Object.entries(effectGroups)) {
    const group = document.createElement('optgroup');
    group.label = label;
    for (const [key, name] of Object.entries(options)) group.append(new Option(name, key));
    select.append(group);
  }
  select.value = Object.hasOwn(effectLabels, selected) ? selected : '';
}

const rules = [
  ['draw', /(?<!自身の)(?<!相手の)デッキを(?:下から)?(?:(?<count>\d+)枚)?引(?:く|ける|き|いて|いた後)/],
  ['look', /(?<!エール)デッキの(?:上|下)から(?:(?<count>\d+)枚|、相手の手札と同じ枚数)を見る/],
  ['discard', /手札(?:の)?\d+枚をアーカイブ(?:する|できる|し、)/],
  ['reveal', /(?<!エール)デッキの上から[^。]*公開(?:する|し、|できる|する枚数)/],
  ['handReset', /自分の手札(?:すべて|全て|\d+枚)を(?:好きな順で)?デッキ(?:の下)?に戻/],
  ['mill', /(?<!エール)デッキ(?:の上)?から[^。]*アーカイブ(?:する|できる|し、)/],
  ['recycle', /アーカイブの[^。]*?(?:デッキに戻|デッキに加|デッキの(?:上|下)に戻)/],
  ['bloom', /Bloom(?:できる|させる|させられる|してもよい|することができる)|Bloomレベルを上げ/],
  ['switch', /交代(?:させ|する|でき)|ポジションに移動(?:させ|する|でき)|センターに移動|ポジションのホロメンを入れ替える/],
  ['ready', /アクティブに(?:する|できる|し、)|お休みしない/],
  ['extraSlot', /枚まで付けられる/],
  ['attach', /(?:に|に振り分けて|に割り振って)付け(?:る|られる|てもよい)/],
  ['cheerGain', /(?:に|に\d+枚ずつ|に割り振って|に振り分けて|に好きな枚数)送(?:る|れる|り、|ってもよい)(?!枚数)/],
  ['cheerMove', /付け替え(?:られる|る|てもよい|、)/],
  ['cheerColor', /エールとして(?:も)?扱う|エールの色すべてを無色にする|エールすべては、2枚として扱う/],
  ['discount', /必要な[^。、]{0,12}-(?:\d+|X)|エール(?:1枚)?を必要とせず|エールを支払わず|ホロパワー:-?3\]を\[ホロパワー:-?[12]/],
  ['power', /ホロパワーに(?:する|できる|し、|加える)/],
  ['boost', /(?:アーツ|特攻)\+(?<amount>\d+)/],
  ['specialDamage', /特殊ダメージ(?<amount>\d+)?を(?:10ずつ割り振って)?与え(?:る|られる|、|てもよい)|特殊ダメージ\+\d+/],
  ['target', /(?:も|を)対象にできる|センターホロメンとコラボホロメンに与える|アーツの対象を[^。]*に変更できる/],
  ['repeat', /(?:アーツ|この能力)をもう\d+回使(?:える|う)|アーツを2回使える/],
  ['life', /相手のライフ-(?<amount>\d+)|相手の減るライフ\+/],
  ['heal', /HP(?:を)?(?<amount>\d+)?(?:すべて)?回復(?:する|できる|し、|させる|。|$)/],
  ['hp', /HP\+(?<amount>\d+)/],
  ['guard', /ダメージ(?:を受けない|を受けなくなる|-(?<amount>\d+)|を受けず)|HPは相手の能力で減らず|かわりに受ける/],
  ['piercing', /ダメージは軽減されない/],
  ['protectLife', /自分の(?:減る)?ライフは(?:相手の能力で)?減らない|自分の減るライフ-/],
  ['weaken', /アーツ-(?<amount>\d+)/],
  ['remove', /(?:相手の|相手は、自身の)(?:ステージ|バック|センター|コラボ|エール|ホロメン|ツール|\[センター)[^。、]*(?:をアーカイブする|デッキの下に戻す|手札に戻す|Debutホロメンに戻す)/],
  ['rest', /お休みさせる|アクティブにならない|アーツを使えない|コラボできない|バトンタッチできない/],
  ['disrupt', /相手は?、?自身の手札|相手の手札(?:を|すべて|から)|お互いの手札すべて/],
  ['dice', /サイコロを(?:\d+回)?振(?:る|れる|り直|り、)|サイコロの目(?:を|の数)|次に出る目の数/],
  ['copy', /の(?:アーツ|能力)を(?:、すべて|1つ選んで)?(?:使える|コピー)/],
  ['identity', /〉としても扱う|ホロメンとして(?:も)?扱う|すべての色として扱う/],
  ['surcharge', /必要な[^。、]{0,12}\+\d+/],
  ['substitute', /かわりに[^。]*アーカイブできる/],
  ['extraUse', /もう1回(?:自分のターン|エールステップ)を開始|使えるLIMITEDのサポート(?:カード)?の枚数は2枚/],
  ['restrict', /しか対象にできない/],
  ['hpSet', /残りHPを\d+にする/],
  ['powerMove', /ホロパワー(?:の上)?から[^。]*手札に加え/],
  ['cheerLoss', /このホロメンのエールすべてをアーカイブする/],
  ['lifeMove', /ライフの上から[^。]*エールデッキの下に戻す/],
  ['keep', /公開した[^。]+手札に加え/],
  ['lifeLoss', /自分のライフ-(?<amount>\d+)/],
];

const previewSources = {
  '推しステージスキル': 'stage', '推しスキル': 'oshi', 'SP推しスキル': 'sp-oshi',
  'アーツ': 'art', 'エクストラ': 'extra', '능력': 'ability', '能力テキスト': 'ability',
};
const previewKeywords = { 'ブルームエフェクト': 'bloom_effect', 'コラボエフェクト': 'collab_effect', 'ギフト': 'gift' };

function classify(source, raw, metadata = {}) {
  const text = raw.normalize('NFKC').replace(/\s+/g,' ').trim();
  const effect = { source, text, ...metadata, actions: [] };
  for (const sentence of text.split('。').map(part => part.trim())) {
    if (!sentence || /^(?:LIMITED:|(?:ツール|ファン|マスコット)は、|このファンは、)/.test(sentence)) continue;
    const clause = sentence.replace(/「[^」]*」/g, '').replace(/\[(?:ターン|ゲーム)に1回\]/g,'');
    const precondition = clause.match(/^([^:]+(?:なら|た時に使える|の時|た時|する時))[,、:]/);
    const cost = clause.match(/(?:^|、)([^、:]+(?:アーカイブできる|デッキの下に戻せる|に戻せる|を公開できる)):/);
    const context = {};
    if (precondition) context.condition = precondition[1];
    if (cost) context.cost = cost[1];
    if (!effect.actions.length) Object.assign(effect, context);
    const add = (kind, evidence, data = {}) => effect.actions.push({ kind, evidence, ...context, ...data });
    if (clause.startsWith('このアーツは') && clause.endsWith('使えない')) {
      add('artLimit',sentence);
      continue;
    }
    if (/なければ使えない|時にしか使えない/.test(clause)) {
      effect.condition ??= clause;
      continue;
    }
    const result = clause.slice(cost ? cost.index + cost[0].length : precondition?.[0].length ?? 0);
    for (const [kind, pattern] of rules) {
      const match = result.match(pattern);
      if (!match) continue;
      const values = {};
      for (const [field, value] of Object.entries(match.groups ?? {})) {
        if (value) values[field] = Number(value);
      }
      add(kind, sentence, values);
    }
    const stage = /ステージに出(?:す|せる|し、)/.test(result);
    const hand = /手札に(?:加え(?:る|られる|、)|戻(?:す|せる))/.test(result);
    const attach = /に(?:割り振って)?付け(?:る|られる)/.test(result);
    if (!stage && !hand && !attach) continue;
    if (hand && /ホロパワーからアーカイブに置かれた時/.test(clause)) {
      add('recover',sentence,{from:'archive',to:'hand'});
      continue;
    }
    const move = result.match(/(?<!エール)デッキから、?|その中から、?|アーカイブの|手札から、?/);
    const data = { to: stage ? 'stage' : attach ? 'attached' : 'hand' };
    if (move) {
      const origin = move[0];
      data.from = origin.startsWith('アーカイブ') ? 'archive' : origin.startsWith('手札') ? 'hand'
        : origin.startsWith('その中') ? 'selection' : 'deck';
      const target = result.slice(move.index + origin.length).match(/^([^、]+?)(\d+)(?:~(\d+))?枚/);
      if (target) {
        data.target = target[1];
        data.count = Number(target[2]);
        if (target[3]) data.maxCount = Number(target[3]);
      }
    }
    const selectedFromDeck = data.from === 'selection' &&
      (effect.actions.some(a => ['look','reveal'].includes(a.kind)) || /デッキから[^。]+公開する。その中から/.test(text));
    if (data.from === 'deck' || selectedFromDeck) add('search',sentence,data);
    if (stage) add('deploy',sentence,data);
    if (hand && data.from === 'archive') add('recover',sentence,data);
    const onStage = /重なっている|付いている|自分の(?:ステージ|バック|ホロメン)|この(?:ホロメン|ツール|マスコット|ファン)/.test(result);
    if (hand && !move && onStage && result.includes('手札に戻') && !result.includes('相手の')) {
      add('return',sentence,{from:'stage',to:'hand'});
    }
  }
  return effect;
}

export function analyzeCardEffects(card) {
  const ja = card.translations?.ja ?? {};
  const effects = [];
  function append(source, text, metadata) {
    if (source === 'extra' && text) {
      text = text.split('。').filter(sentence => !extraTrait(card, sentence)).join('。');
    }
    if (text?.trim()) effects.push(classify(source,text,metadata));
  }
  // Basic cheer reminder text is shared by the game, not an activated ability.
  if (card.cardTypeCode !== 'supportCheer') append('ability',ja.abilityText);
  for (const [field,source] of [['stageSkill','stage'],['oshiSkill','oshi'],['spOshiSkill','sp-oshi']]) {
    const skill = ja[field];
    if (skill) append(source,skill.effect,{name:skill.name, powerCost:skill.cost});
  }
  append(card.keyword?.typeCode ?? 'keyword',ja.keyword?.effect,{name:ja.keyword?.name});
  for (const [index, art] of (ja.arts ?? []).entries()) {
    append('art',art.effect,{ index, name:art.name, cheerCost:card.arts?.[index]?.costCount });
  }
  append('extra',ja.extra);
  let artIndex = 0;
  for (const [heading,printed] of ja.originalSections ?? []) {
    const [title,...lines] = printed.split('\n');
    const keyword = title.match(/^[［\[]([^］\]]+)/)?.[1];
    const source = previewSources[heading] ?? previewKeywords[keyword] ?? 'keyword';
    const body = ['ability','extra'].includes(source) ? printed : lines.join('\n');
    append(source,body,source === 'art' ? {index:artIndex++} : {});
  }
  const categories = [...new Set(effects.flatMap(e=>e.actions.map(a=>a.kind)))];
  return { categories, effects, traits: cardTraits(card) };
}

const categoryCache = new WeakMap();

export function cardCategories(card) {
  if (!card) return [];
  if (!categoryCache.has(card)) categoryCache.set(card,analyzeCardEffects(card).categories);
  return categoryCache.get(card);
}

function countByCard(main, catalog, classifyCard) {
  const totals = {};
  for (const [number, copies] of Object.entries(main)) {
    for (const category of classifyCard(catalog.get(number))) {
      totals[category] = (totals[category] ?? 0) + copies;
    }
  }
  return totals;
}

export const deckEffectCounts = (main, catalog) => countByCard(main, catalog, cardCategories);
export const deckTraitCounts = (main, catalog) => countByCard(main, catalog, cardTraits);
