const koreanAmount = '(?:[0-9０-９]+(?:[ \t]*[~～–-][ \t]*[0-9０-９]+)?|한|두|세|네|다섯)[ \t]*(?:장|매)';
const japaneseAmount = '[0-9０-９]+(?:[〜～~–-][0-9０-９]+)?枚';
const koDraw = `(?<drawKo>${koreanAmount})(?:을|를)?[ \t]*(?:뽑[가-힣]*|드로우(?:[ \t]*[하한할해했][가-힣]*)?)`;
const jaDraw = `(?<drawJa>${japaneseAmount})(?:を)?[ \t]*(?:引[くきいけ][ぁ-ん]*|ドロー(?:する|し[てた]?|できる)?)`;
const koLook = `(?<lookKo>${koreanAmount})(?:을|를)?[ \t]*(?:확인[가-힣]*|보(?:고|며|면|거나|는[가-힣]*)|본다)`;
const jaLook = `(?:上|下)から[ \t]*(?<lookJa>${japaneseAmount})(?:を)?[ \t]*(?:見る|見[てた]|確認する|確認し[てた]?)`;

const koDestination = '(?:(?:손)?패(?:로|에)[ \t]*(?:넣[가-힣]*|더[하해한할][가-힣]*|추가[가-힣]*)|스테이지에[ \t]*[낸내][가-힣]*)';
const jaDestination = '(?:手札に加[ぁ-ん]+|ステージに出[ぁ-ん]+)';
const koTarget = '(?:〈[^〉\\n]+〉|(?!(?:뽑|드로우|공개|찾|선택|그[ \\t]*중에서))[^.!?。！？\\n]){1,100}?';
const jaTarget = '(?:〈[^〉\\n]+〉|(?!(?:枚引|ドロー|公開|探|選|その中から))[^。！？.!?\\n]){1,100}?';
const koSearch = `(?:덱(?:에서|으로부터)|그[ \t]*중에서)[ \t,]*(?<searchKo>${koTarget})(?:을|를)?[ \t]*(?:(?:공개|찾[가-힣]*|골[라랐][가-힣]*|선택)[^.!?。！？\\n]{0,55}?${koDestination}|(?:서치|검색)[ \t]*[하한할해했][가-힣]*)`;
const jaSearch = `(?:デッキ|その中)から[ \t、,]*(?<searchJa>${jaTarget})(?:を)?[ \t]*(?:(?:公開|探[ぁ-ん]*|選[ぁ-ん]*)[^。！？.!?\\n]{0,55}?${jaDestination}|サーチ(?:する|し[てた]?|できる)?)`;
const actions = new RegExp([koLook, jaLook, koDraw, jaDraw, koSearch, jaSearch].join('|'), 'dgu');

export function effectHighlightParts(text) {
  const parts = [];
  let cursor = 0;
  for (const match of text.matchAll(actions)) {
    const [key, [start, end]] = Object.entries(match.indices.groups).find(([, range]) => range);
    if (start > cursor) parts.push({ text: text.slice(cursor, start) });
    parts.push({ text: text.slice(start, end), kind: key.slice(0, -2) });
    cursor = end;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) });
  return parts;
}
