export const artBonusColors = {
  white: '흰색', green: '초록', red: '빨강', blue: '파랑', purple: '보라', yellow: '노랑',
};
const colorNames = {
  흰: '흰색', 백: '흰색', 녹: '초록', 녹색: '초록', 적: '빨강', 적색: '빨강',
  청: '파랑', 청색: '파랑', 자: '보라', 자색: '보라', 황: '노랑', 황색: '노랑',
  빨간색: '빨강', 파란색: '파랑', 보라색: '보라', 노란색: '노랑', 초록색: '초록',
};
export const artBonusPattern = /(\[(?:흰색|초록|빨강|파랑|보라|노랑) \+\d+\])/u;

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
  return result;
}
