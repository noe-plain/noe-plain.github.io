import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assessColour, rgbToHsv, hsvToRgb, interfaceAccent } from './colour-picker.mjs';
test('slide contrast is independent of white UI accents',()=>{
  assert.equal(assessColour('DB5461').allowed,false); // Existing default remains configurable as before; rule only gates new choices.
  assert.equal(assessColour('#eeeeee').allowed,true);
  assert.equal(assessColour('#CFFFFF').allowed,true);
  assert.equal(assessColour('#CFFFFF').text,'#000000');
  assert.equal(assessColour('#FF00D7').allowed,false);
  assert.equal(assessColour('#FF00D7').reading.toFixed(1),'6.2');
  assert(assessColour(interfaceAccent('#CFFFFF')).againstWhite>=3);
  assert.equal(interfaceAccent('#DB5461'),'#db5461');
  assert.equal(assessColour('#000000').text,'#ffffff');
  assert.equal(assessColour('#ffffff').text,'#000000');
  assert.equal(assessColour('#bad'),null);
  for(const hex of ['#db5461','#abc102','#808080','#000000','#ffffff','#00ff00','#123456']){
    assert.equal(hsvToRgb(rgbToHsv(hex)),hex);
    const rating=assessColour(hex);
    if(rating.allowed)assert(rating.reading>=7);
  }
});
