// Generate a multi-size 32-bit .ico with the same fingerprint motif as public/lens.svg.
export function windowsIcon(){
  const sizes=[16,24,32,48,64,128];
  const header=Buffer.alloc(6+16*sizes.length);
  header.writeUInt16LE(1,2);
  header.writeUInt16LE(sizes.length,4);
  let offset=header.length;
  const images=sizes.map((n,k)=>{
    const mask=Math.ceil(n/32)*4*n;
    const image=Buffer.alloc(40+4*n*n+mask);
    image.writeUInt32LE(40,0);
    image.writeUInt32LE(n,4);image.writeUInt32LE(2*n,8);
    image.writeUInt16LE(1,12);image.writeUInt16LE(32,14);
    image.writeUInt32LE(n*n*4,20);
    for (let y=0;y<n;y++) for(let x=0;x<n;x++){
      const a=(x+0.5)/n*2-1,b=(y+0.5)/n*2-1;
      const alpha=Math.max(0,Math.min(1,0.5+(0.58-Math.hypot(Math.max(0,Math.abs(a)-0.39),Math.max(0,Math.abs(b)-0.39)))*n/2));
      const u=a*0.966+b*0.259,v=b*0.966-a*0.259;
      const radius=Math.hypot(u-(v>0?v*v*Math.sign(u)*0.29:0),Math.min(0,v));
      const cut=Math.abs(u)>0.48 && v>0.18 && v<0.33 || (u<-0.24 && u> -0.06 && v< -0.36 && radius<0.55);
      const ridge=Math.min(...[0.19,0.4,0.61].map(r=>Math.abs(radius-r)));
      const dist=Math.min(cut?1:ridge,v>=-0.02 && v<0.51 ? Math.abs(u) : 1);
      const opacity=Math.max(0,Math.min(1,0.5+(0.049-dist)*n/2))*(v<0.65-u*u*0.55?1:0);
      const p=40+4*((n-y-1)*n+x);
      const colors=[248,110-47*b,96+20*a+27*b];
      for(let c=0;c<3;c++)image[p+c]=Math.round(colors[c]*(1-opacity)+255*opacity);
      image[p+3]=Math.round(alpha*255);
      if(!alpha)image[40+n*n*4+(n-y-1)*Math.ceil(n/32)*4+Math.floor(x/8)]|=128>>(x%8);
    }
    const pos=6+16*k;
    header[pos]=n;header[pos+1]=n;
    header.writeUInt16LE(1,pos+4);header.writeUInt16LE(32,pos+6);
    header.writeUInt32LE(image.length,pos+8);header.writeUInt32LE(offset,pos+12);
    offset+=image.length;
    return image;
  });
  return Buffer.concat([header,...images]);
}
