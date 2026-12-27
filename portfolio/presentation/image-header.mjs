import { MAX_PIXELS } from './model.mjs?v=20261227-archive';
import { inspectImageHeader } from '../shared/image-header.mjs';

export const inspectPhotoHeader=blob=>inspectImageHeader(blob,{maxPixels:MAX_PIXELS});

export async function decodePhotoWithTimeout(image,ms=15000){
  let timer;
  try{
    await Promise.race([image.decode(),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('Bild konnte nicht rechtzeitig geladen werden.')),ms);
    })]);
  }finally{clearTimeout(timer);}
}
