(function output(S){
  'use strict';
  // Browser encoders set a fixed resolution for canvas exports. Write the
  // physical pixel spacing for the chosen print width into one pHYs chunk.
  function physicalPng(bytes,dpi){
    const src=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const ppm=Math.round(dpi/0.0254);
    const block=new Uint8Array(21),buf=new DataView(block.buffer);
    buf.setUint32(0,9);buf.setUint32(4,0x70485973);buf.setUint32(8,ppm);buf.setUint32(12,ppm);
    block[16]=1;
    let crc=-1;
    for(const v of block.subarray(4,17)){
      crc^=v;
      for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    buf.setUint32(17,~crc);
    const parts=[bytes.subarray(0,8)];
    for(let off=8;off<bytes.length;){
      const n=src.getUint32(off)+12,key=src.getUint32(off+4);
      if(key!==0x70485973)parts.push(bytes.subarray(off,off+n));
      if(key===0x49484452)parts.push(block);
      off+=n;
    }
    return new Blob(parts,{type:'image/png'});
  }
  function pixels(fig,dpi){
    return [fig.widthMm,fig.heightMm].map(mm=>Math.round(mm*dpi/25.4));
  }
  async function rasterize(fig,dpi=600){
    const [w,h]=pixels(fig,dpi);
    S.check(w*h<=32000000&&Math.max(w,h)<16000,'图幅过大。请降低分辨率、筛选资源或使用 SVG。');
    const svg=fig.svg.replace(/width="[^"]+mm" height="[^"]+mm"/,`width="${w}" height="${h}"`);
    const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
    const canvas=document.createElement('canvas');
    try{
      const image=new Image();
      image.src=url;await image.decode();
      canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='white';ctx.fillRect(0,0,w,h);ctx.drawImage(image,0,0,w,h);
      const encoded=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      S.check(encoded,'浏览器无法输出此尺寸。请改用 SVG。');
      return physicalPng(new Uint8Array(await encoded.arrayBuffer()),dpi);
    }finally{canvas.width=canvas.height=1;URL.revokeObjectURL(url);}
  }
  Object.assign(S,{physicalPng,pixels,rasterize});
})(globalThis.Scope ||= {});
