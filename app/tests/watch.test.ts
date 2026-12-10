import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cases} from '../src/data/cases';
import {supersededBy} from '../src/watch';

test('a later watch change preserves the original pair evidence even after the market flips back', () => {
  const [item] = cases;
  const first = {mint:item.mint,old:item.old.address,next:item.next.address,from:'CONFIRMED',to:'SPLIT_ACTIVE',
    at:Date.parse(item.capturedAt)+5000};
  const second = {...first,from:'SPLIT_ACTIVE',to:'CONFIRMED',at:first.at+5000};
  const changes = [first,second];
  assert.equal(supersededBy(item,'CONFIRMED',changes),first);
  assert.equal(supersededBy({...item,capturedAt:new Date(first.at).toISOString()},'SPLIT_ACTIVE',changes),second);
  assert.equal(supersededBy({...item,capturedAt:new Date(second.at).toISOString()},'CONFIRMED',changes),undefined);
  assert.equal(supersededBy({...item,old:item.next,next:item.old},'CONFIRMED',changes),undefined);
  assert.equal(supersededBy({...item,mint:cases[1].mint},'CONFIRMED',changes),undefined);
});
