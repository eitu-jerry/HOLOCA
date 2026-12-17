import { readFileSync, writeFileSync } from 'node:fs';
import { buildSnapshot } from '../deck-analysis.mjs';

const [input = 'data/tournament-decks.json', output = 'data/deck-analysis.json'] = process.argv.slice(2);
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const catalog = new Map(read('data/official-cards.json').map(card => [card.cardNumber, card]));
const result = buildSnapshot(read(input), catalog);
if (!result.included) throw new Error('분석 가능한 대회 덱이 없습니다.');
writeFileSync(output, JSON.stringify(result) + '\n');
console.log('대회 덱 분석', result.included, '건, 제외', result.excluded, '건, 유형', Object.keys(result.types).length);
