export function paintOled(canvas,display) {
  if(!canvas||!display?.pixels||canvas.dataset.digest===display.digest)return false;
  canvas.width=display.width??128;
  canvas.height=display.height??32;
  canvas.dataset.digest=display.digest;
  const context=canvas.getContext('2d'),pixels=context.createImageData(canvas.width,canvas.height);
  for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++) {
    const lit=display.pixels[x+(y>>3)*canvas.width]&(1<<(y&7)),pixel=(y*canvas.width+x)*4;
    pixels.data[pixel]=lit?175:18;
    pixels.data[pixel+1]=lit?247:40;
    pixels.data[pixel+2]=lit?220:43;
    pixels.data[pixel+3]=255;
  }
  context.putImageData(pixels,0,0);
  return true;
}
