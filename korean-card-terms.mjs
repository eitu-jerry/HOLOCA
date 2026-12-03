export const artBonusColors = {
  white: '흰색', green: '초록', red: '빨강', blue: '파랑', purple: '보라', yellow: '노랑',
};
const colorNames = {
  흰: '흰색', 백: '흰색', 녹: '초록', 녹색: '초록', 적: '빨강', 적색: '빨강',
  청: '파랑', 청색: '파랑', 자: '보라', 자색: '보라', 황: '노랑', 황색: '노랑',
  빨간색: '빨강', 파란색: '파랑', 보라색: '보라', 노란색: '노랑', 초록색: '초록',
};
export const artBonusPattern = /(\[(?:흰색|초록|빨강|파랑|보라|노랑) \+\d+\])/u;

const effectColorNames = {
  ...colorNames,
  백색: '흰색', 하양: '흰색', 하얀: '흰색', 화이트: '흰색',
  그린: '초록',
  빨간: '빨강', 붉은: '빨강', '붉은 색': '빨강', 레드: '빨강',
  파란: '파랑', 푸른: '파랑', 파랗: '파랑', 블루: '파랑',
  퍼플: '보라', 노란: '노랑', 옐로: '노랑', 옐로우: '노랑',
};
const koreanColors = [...new Set([...Object.keys(effectColorNames), ...Object.values(artBonusColors)])]
  .sort((left, right) => right.length - left.length).join('|');
const koColor = `(?:${koreanColors})`;
const koColorList = `${koColor}(?:[ \\t]*(?:이나|이거나|나|또는|혹은|및|과|와|·|/|,)[ \\t]*${koColor})*`;
const japaneseColorCodes = { 白: 'white', 緑: 'green', 赤: 'red', 青: 'blue', 紫: 'purple', 黄: 'yellow' };
const jaColor = '[白緑赤青紫黄]';
const koreanEffectColors = new RegExp([
  '〈[^〉]*〉',
  `색(?:상)?(?:이|은|을(?:[ \\t]+가진)?|으로)[ \\t]*(?<list>백록|${koColorList})(?=$|[^가-힣]|이|일|인|라면|라고|(?:으)?로|거나|의|[가는를](?![가-힣]))`,
  `(?<![가-힣A-Za-z0-9#])(?<single>${koColor})(?=[ \\t]*(?:홀로멤|엘(?:$|[^가-힣]|[은는이가을를의에도만과와]|카드)|[+＋−－-][ \\t]*[0-9０-９]|이외의|[이가][ \\t]+아닌|(?:으)?로(?:도)?[ \\t]+취급))`,
].join('|'), 'dgu');
const japaneseEffectColors = new RegExp([
  '〈[^〉]*〉',
  `色[がはを](?<list>${jaColor}+(?:(?:か|または|と|、|・)${jaColor}+)*)`,
  `(?<single>${jaColor})(?=(?:色)?(?:ホロメン|エール|[+＋−－-][0-9０-９]|以外|として扱))`,
].join('|'), 'dgu');
const koreanColorCodes = new Map(Object.entries(artBonusColors).map(([code, label]) => [label, code]));

function* effectColorRanges(text, original) {
  const pattern = original ? japaneseEffectColors : koreanEffectColors;
  for (const match of text.matchAll(pattern)) {
    const range = match.indices.groups.list ?? match.indices.groups.single;
    if (!range) continue;
    const [start, end] = range;
    const value = text.slice(start, end);
    if (!original && value === '백록') {
      yield { start, end, label: '흰색과 초록' };
      continue;
    }
    const colors = original ? jaColor : koColor;
    for (const token of value.matchAll(new RegExp(colors, 'gu'))) {
      const name = token[0];
      const offset = start + token.index;
      // 백 홀로멤 refers to the back position.
      if (name === '백' && /^[ \t]*홀로멤/u.test(text.slice(offset + 1))) continue;
      const label = original ? name : effectColorNames[name] ?? name;
      const color = original ? japaneseColorCodes[name] : koreanColorCodes.get(label);
      yield { start: offset, end: offset + name.length, label, color };
    }
  }
}

export function effectColorParts(text, original = false) {
  const parts = [];
  let cursor = 0;
  const targetPattern = original ? /^(?:ホロメン|エール)/u : /^[ \t]*(?:홀로멤|엘)/u;
  for (const { start, end, color } of effectColorRanges(text, original)) {
    if (!color) continue;
    const target = text.slice(end).match(targetPattern)?.[0] ?? '';
    if (start > cursor) parts.push({ text: text.slice(cursor, start) });
    cursor = end + target.length;
    parts.push({ text: text.slice(start, cursor), color });
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) });
  return parts;
}

// Apply display terminology to Korean text without changing the source or its attribution.
export function normalizeKoreanCardTerms(text, japanese = '') {
  let result = text
    .replace(/홀로멤버|홀로멘|홀로맨/g, '홀로멤')
    .replace(/추격\s*(?=홀로멤|스테이지\s*스킬|스킬)/g, '오시 ')
    .replace(/(센터|콜라보|백)홀로멤/g, '$1 홀로멤')
    .replace(/바[통톤턴]\s*터치|배턴\s*터치/g, '바통터치')
    .replace(/대미지/g, '데미지')
    .replace(/홀로\s+파워/g, '홀로파워')
    .replace(/손패/g, '패')
    .replace(/키라키라[ \t]*비비/g, '키키라라 비비')
    .replace(/하코스[ \t]*베일즈/g, '하코스 벨즈')
    .replace(/이치조/g, '이치죠')
    .replace(/카에라/g, '카엘라')
    .replace(/스바[ \t]*친구/g, '스바토모')
    .replace(/([가-힣])파소콘/g, '$1 컴퓨터')
    .replace(/파소콘/g, '컴퓨터')
    .replace(/코요리의 조수(?!군)/g, '코요리의 조수군')
    .replace(/휴식 중인/g, '휴식 상태인')
    .replace(/쉬는 상태|쉰 상태/g, '휴식 상태')
    .replace(/블룸\s*(?=(?:하|한|할|해|했|시키|시킨|시킬|시켜))/g, 'Bloom')
    .replace(/\bBloom[ \t]+(?=(?:하|한|할|해|했|시키|시킨|시킬|시켜))/gi, 'Bloom')
    .replace(/(?:블룸|Bloom)\s*이펙트/gi, '블룸 이펙트')
    .replace(/액티브한|액티브 상태의/g, '액티브 상태인')
    .replace(/[\[［](흰색|초록색|빨간색|파란색|보라색|노란색|초록|빨강|파랑|보라|노랑|녹색|적색|청색|자색|황색|흰|백|녹|적|청|자|황)\s*[+＋]\s*(\d+)[\]］]/gu,
      (_, color, value) => `[${colorNames[color] ?? color} +${value}]`)
    .replace(/(?:옐|에일)(?!로(?:우|[ \t]+(?:마이크|인핸스)))(?=$|[^가-힣]|로서|카드|덱|(?:은|는|이|가|을|를|의|에|로|도|만|과|와|마다|까지)(?![가-힣]))/g, '엘')
    .replace(/응원\s*(덱|카드)/g, '엘 $1');
  if (japanese?.includes('パソコン')) {
    result = result.replace(/\bPC\b/gi, '컴퓨터');
  }
  if (japanese?.includes('エール') && !japanese.includes('応援')) {
    result = result.replace(/응원(?=$|[^가-힣]|(?:은|는|이|가|을|를|의|에|로|도|만|과|와|마다|까지)(?![가-힣]))/g, '엘');
  }
  if (japanese?.includes('お休み')) {
    result = result
      .replace(/쉬게 한다/g, '휴식 상태로 만든다')
      .replace(/쉬게 할 수 있다/g, '휴식 상태로 만들 수 있다')
      .replace(/쉬지 않(?:습니다|는다)/g, '휴식 상태가 되지 않는다')
      .replace(/쉬지 않고/g, '휴식 상태가 되지 않고');
  }
  let normalized = '';
  let cursor = 0;
  for (const { start, end, label } of effectColorRanges(result, false)) {
    normalized += result.slice(cursor, start) + label;
    const suffix = result.slice(end);
    if (result.slice(start, end) === '파랗' && suffix.startsWith('거나')) normalized += '이';
    if (/^(?:홀로멤|엘)/u.test(suffix)) normalized += ' ';
    cursor = end;
    if (result.slice(start, end) === '백록' && suffix.startsWith('의 경우')) {
      normalized += '인';
      cursor += 1;
    }
    if (label === '보라') {
      const particle = suffix.match(/^(이라면|이라고|이나|이거나|이(?=[ \t]|$)|은(?=[ \t])|을(?=[ \t])|으로)/u)?.[0];
      if (particle) {
        normalized += { 이라면: '라면', 이라고: '라고', 이나: '나', 이거나: '거나', 이: '가', 은: '는', 을: '를', 으로: '로' }[particle];
        cursor += particle.length;
      }
    }
  }
  return normalized + result.slice(cursor);
}
