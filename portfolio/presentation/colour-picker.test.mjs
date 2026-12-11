import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assessColour, rgbToHsv, hsvToRgb } from './colour-picker.mjs';
test('new colours remain distinct against white and meet text contrast on the slide',()=>{
  assert.equal(assessColour('DB5461').allowed,true);
  assert.equal(assessColour('#eeeeee').allowed,false);
  assert.equal(assessColour('#000000').text,'#ffffff');
  assert.equal(assessColour('#ffffff').text,'#000000');
  assert.equal(assessColour('#bad'),null);
  for(const hex of ['#db5461','#abc102','#808080','#000000','#ffffff','#00ff00','#123456']){
    assert.equal(hsvToRgb(rgbToHsv(hex)),hex);
    const rating=assessColour(hex);
    if(rating.allowed)assert(rating.reading>=4.5&&rating.againstWhite>=3);
  }
});
