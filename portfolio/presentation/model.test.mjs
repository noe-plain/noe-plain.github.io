import { canonicalTime, dialValue } from './time-picker.mjs';
import assert from 'node:assert/strict';
import { calendarDays } from './calendar.mjs';
import { test } from 'node:test';
import { newSlide, normalizeProject, contrastText, validCue, cuesForRun, secondsValue, movement, wrapPhoto, localDay, photoDimensions, PHOTO_QUALITY, pointerTravelled, cropPosition } from './model.mjs';
test('the four types retain one common theme and keep their place in the deck',()=>{
  const slides=['text','split','image','show'].map(newSlide);
  slides[0].photos=['not-for-text'];slides[1].photos=['long-id-1','long-id-2'];
  slides[3].photos=['long-id-1','long-id-2','long-id-1'];
  const p=normalizeProject({name:'Konzert',colour:'#FFAABB',slides});
  assert.equal(p.colour,'#ffaabb');assert.deepEqual(p.slides.map(s=>s.type),['text','split','image','show']);
  assert.deepEqual(p.slides.map(s=>s.photos.length),[0,1,0,2]);
  assert.equal(movement(p.slides,0,3)[3].id,slides[0].id);
});
test('theme contrast and timer limits are safe',()=>{
  assert.equal(contrastText('#ffffff'),'#000000');assert.equal(contrastText('#000000'),'#ffffff');
  assert.equal(contrastText('#777777'),'#000000');assert.equal(secondsValue(-4),1);assert.equal(secondsValue(500),120);
  assert.equal(wrapPhoto(3,3),0);assert.equal(wrapPhoto(-1,3),2);
});
test('local-time cues are valid, ordered and never fire retroactively',()=>{
  assert.equal(validCue('2026-02-30T10:05'),'');
  const slides=[{cue:'2026-12-10T16:17'},{cue:'2026-12-10T16:05'},{cue:'2026-12-10T16:14'},{cue:''}];
  const due=cuesForRun(slides,new Date('2026-12-10T16:10').getTime());
  assert.deepEqual(due.map(x=>x.index),[2,0]);
});

test('today and tomorrow stay in local calendar order across a month change',()=>{
  assert.equal(localDay(0,new Date(2026,11,31,23,30)), '2026-12-31');
  assert.equal(localDay(1,new Date(2026,11,31,23,30)), '2027-01-01');
});

test('new decks use the new accent while previously chosen colours are preserved',()=>{
  assert.equal(normalizeProject().colour,'#db5461');
  assert.equal(normalizeProject({colour:'#3648E5'}).colour,'#3648e5');
  assert.equal(contrastText('#db5461'),'#000000');
  assert.equal(normalizeProject({colour:'#1833cc'}).colour,'#1833cc');
  assert.equal(contrastText('#3648e5'),'#ffffff');
});

test('calendar starts on Monday and handles leap days',()=>{
  const cells=calendarDays(new Date(2028,1,15,12));
  assert.equal(cells[0].key,'2028-01-31');
  assert.equal(cells.filter(cell=>cell.inMonth).length,29);
  assert(cells.some(cell=>cell.inMonth&&cell.key==='2028-02-29'));
});

test('Diashow photo resolution, compression and the 50-pixel threshold',()=>{
  assert.deepEqual(photoDimensions(7680,4320),{width:3840,height:2160});
  assert.deepEqual(photoDimensions(1920,1080),{width:1920,height:1080});
  assert.equal(PHOTO_QUALITY,.90);
  assert(!pointerTravelled({x:0,y:0},{x:30,y:39}));
  assert(pointerTravelled({x:0,y:0},{x:30,y:40}));
});

test('cover places vertical focus at one third and horizontal focus in the middle',()=>{
  assert.equal(cropPosition({x:.5,y:.5},1000,2000,1000,1000),'50% 66.667%');
  assert.equal(cropPosition({x:.6,y:.3},2000,1000,1000,1000),'70% 50%');
  assert.equal(cropPosition({x:1,y:1},1000,1500,1000,1000),'50% 100%');
  assert.equal(cropPosition(null,1000,2000,1000,1000),'50% 50%');
});

test('time entry accepts Swiss and colon spelling but rejects times outside the day',()=>{
  assert.equal(canonicalTime('7.05'),'07:05');
  assert.equal(canonicalTime('23:59'),'23:59');
  for(const value of ['24:00','18:60','12','7:5',''])assert.equal(canonicalTime(value),'');
  assert.equal(normalizeProject({transition:'dip'}).transition,'dip');
  assert.equal(normalizeProject({transition:'mystery'}).transition,'none');
});

test('clock geometry differentiates both 24-hour rings and all sixty individual minutes',()=>{
  for(let i=0;i<60;i++){
    const a=i*Math.PI/30;
    assert.equal(dialValue(.42*Math.sin(a),-.42*Math.cos(a),'minute'),i);
  }
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    assert.equal(dialValue(.42*Math.sin(a),-.42*Math.cos(a),'hour'),i||12);
    assert.equal(dialValue(.27*Math.sin(a),-.27*Math.cos(a),'hour'),i?i+12:0);
  }
  assert.equal(dialValue(0,0,'hour'),null);
});
