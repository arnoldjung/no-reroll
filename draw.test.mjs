import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceId, roster, rank, pack, unpack, windowStart } from './draw.mjs';
import { roundAt, verify } from './beacon.mjs';
import { classify, defaults, filterLines } from './cleaner.mjs';

test('optional cleanup keeps original lines and explains matching, time and duplicate filters',()=>{
  const variants = filterLines("I'm interested!\nI’m interested\nIM INTERESTED.\nVery (interested) please\nuninterested\nLikely\nAnn",defaults,true,true);
  assert.deepEqual(classify(variants).kept.map(e=>e.name),['uninterested','Likely','Ann']);
  const rows = filterLines("Ann\n&#x20;·\nYesterday at 2:30 PM\nI'm interested!\nReply\nAnn!\nAnn Marie\nJo\n2h",defaults,true,true);
  const {kept,removed} = classify(rows);
  assert.deepEqual(kept.map(e=>e.name),['Ann','Ann Marie','Jo']);
  assert.equal(removed.length,6);
  assert.equal(removed[3].row.raw,'Reply');
  assert.equal(removed[4].reason,'Duplicate of Ann');
  const list = 'Ann\nAnn Marie\nAnnie';
  assert.equal(classify(filterLines(list,'ann',false,false)).kept.length,2);
  assert.deepEqual(classify(filterLines(list,'ann',true,false)).kept.map(e=>e.name),['Annie']);
});

const start = 1692803367000 + 1000011 * 3000;
const beacon = {round:1000012,signature:'8f3a8521058b7b7084e1ad48aeebe482e5a3797202c8cd5588b002025f7895cb2432c094011544dc37155595755635c0'};
test('window floors to five minutes and uses the exact signed quicknet round', () => {
  assert.equal(windowStart(start+299999),start);
  assert.equal(windowStart(start+300000),start+300000);
  assert.equal(roundAt(start),beacon.round);
  assert.equal(verify(roundAt(start),beacon),'b7cd0eb4a9da521159d5482e05ae9bde1af3ab0052927062761af77778446154');
  assert.throws(()=>verify(beacon.round+100,beacon));
  assert.throws(()=>verify(beacon.round,{...beacon,signature:'0'.repeat(96)}));
});

test('v2 scores bind the whole canonical roster, source, window and randomness',async ()=>{
  const seed = verify(beacon.round,beacon);
  const draw = [2,'123',['A','B'],start];
  assert.deepEqual(unpack(pack(draw)),draw);
  assert.throws(()=>unpack(pack([...draw.slice(0,3),start+1])));
  await assert.rejects(rank(draw));
  const hashes = async d => (await rank(d,seed)).map(s=>s.hash);
  const original = await hashes(draw);
  assert.deepEqual(await hashes([2,'123',roster('b.\na\nA').names,start]),original);
  for (const other of [[2,'123',['A','B','C'],start],[2,'124',['A','B'],start],[2,'123',['A','B'],start+300000]]) {
    assert.ok((await hashes(other)).every(hash=>!original.includes(hash)));
  }
});

test('Facebook aliases and tracking links keep the same post ID', () => {
  for (const link of [
    'https://www.facebook.com/groups/g/posts/123/?ref=123#comment',
    'https://m.facebook.com/groups/77/permalink/123?comment_id=888',
    'https://facebook.com/groups/g/?multi_permalinks=123'
  ]) assert.equal(sourceId(link), '123');
  assert.notEqual(sourceId('https://facebook.com.evil.test/groups/g/posts/123'), '123');
  for (const link of ['javascript:alert(1)', 'https://user:password@example.org',
    'https://facebook.com/share/p/abc', 'https://facebook.com/groups/g/posts/123?multi_permalinks=456'])
    assert.throws(()=>sourceId(link));
});

test('general links keep meaningful query values and share normalized receipts', () => {
  const id = sourceId('http://EXAMPLE.org/items/?z=2&utm_source=email&id=42&fbclid=123#details');
  assert.equal(id,'https://example.org/items?id=42&z=2');
  assert.notEqual(id,sourceId('https://example.org/items?id=43&z=2'));
  const draw = [1,id,['A','B']];
  assert.deepEqual(unpack(pack(draw)),draw);
  assert.throws(()=>unpack(pack([1,'https://example.org/?utm_campaign=foo',['A','B']])));
});

test('Marketplace URLs use the listing independently of tracking and device', () => {
  const id = sourceId('https://m.facebook.com/marketplace/item/123/?ref=feed');
  assert.equal(id, 'https://www.facebook.com/marketplace/item/123');
  assert.equal(sourceId(id),id);
  assert.notEqual(id,'123');
});

test('name variants, invisible characters and repeated entries', () => {
  const {names,repeats} = roster("Ａnne－Marie\nANNE MArie\nA\u200BnneMarie\nJo O’Neil\njo o'neil\nZoë\nZoe\u0308\n李明");
  assert.deepEqual(names, ['Anne-Marie','Jo O’Neil','Zoë','李明']);
  assert.equal(repeats.length, 4);
  assert.deepEqual(roster('• Alice, 🎁\nAlice!\nSmith, Jo\nAnne-Marie (J.)\nO’Neil;'), {
    names: ['Alice','Anne-Marie J.','O’Neil','Smith Jo'], repeats: ['Alice']
  });
  assert.throws(()=>roster('---'));
});

test('stable v1 ranking with fixed SHA-256 vector', async () => {
  const scores = await rank([1,'123',['A','B']]);
  assert.equal(scores[0].name,'B');
  assert.equal(scores[0].hash,'19f5e1e72f3a05dffdc1af8a4fc16707bc71725bea4c227f29938b5641eb0e53');
  const extended = await rank([1,'123',roster('b.\na\nC\nA').names]);
  assert.deepEqual(extended.filter(s=>s.name!=='C').map(s=>s.hash), scores.map(s=>s.hash));
  assert.notDeepEqual(await rank([1,'124',['A','B']]),scores);
});

test('shared links round trip and reject forged or noncanonical fields', () => {
  const draw = [1,'123',['B','Éva','李明']];
  assert.deepEqual(unpack(pack(draw)), draw);
  for (const invalid of [[...draw,'winner'],[1,'123',['A','a']],[1,'123',['B','A']],[2,'123',['A','B']]])
    assert.throws(()=>unpack(pack(invalid)));
});
