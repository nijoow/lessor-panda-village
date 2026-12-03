import { seeded } from "./forest-mesh.mjs";

// Bark marks wrap across UV seams. Cherry lenticels run across the trunk,
// while the conifer carries long tapered plates and shallow fibrous creases.
export function forestBark(cherry) {
  const random = seeded(cherry ? 348 : 227);
  const colors = cherry ? ["#775d59","#9d7770","#ad8980","#634c4b"] : ["#74614a","#9b8264","#ad9272","#645744"];
  const marks = [];
  for (let i = 0; i < 95; i++) {
    const x = random(0,256), y = random(0,256), w = random(1.8,8.0), len = random(19,80), sway = random(-8,8);
    marks.push('<path d="M'+x+' '+y+'q'+(-w+sway)+' '+len*.48+' '+sway+' '+len+'q'+(w-sway)+' '+(-len*.53)+' '+(-sway)+' '+(-len)+'Z" fill="'+colors[i%4]+'" opacity=".54"/>');
  }
  for (let i = 0; i < (cherry ? 139 : 45); i++) {
    const x = random(0,256), y = random(0,256), w = random(3,20), h = random(.7,2.8);
    const d = cherry ? 'm0 0 q'+w*.40+' '+(-h*1.4)+' '+w+' '+(-h*.8) : 'm0 0 q2 -3 3 -9';
    marks.push('<g transform="translate('+x+' '+y+')"><path d="'+d+'" fill="none" stroke="'+colors[3]+'" opacity=".78" stroke-linecap="round" stroke-width="'+h+'"/><path d="'+d+'" transform="translate(1 1.2)" fill="none" stroke="'+colors[2]+'" opacity=".86" stroke-width="'+h*.58+'"/></g>');
  }
  const repeat = [];
  for (const x of [-256,0,256]) for (const y of [-256,0,256]) repeat.push('<use href="#grain" xlink:href="#grain" x="'+x+'" y="'+y+'"/>');
  return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="256" height="256"><rect width="256" height="256" fill="'+(cherry ? '#94756d' : '#8d765b')+'"/><defs><g id="grain">'+marks.join("")+'</g></defs>'+repeat.join("")+'</svg>';
}

const blossomPalettes = [
  ["#c37889","#e5a3aa","#f3c0c2","#ffded7","#fcefdd"],
  ["#c68a91","#eaaeb2","#f7c9c6","#ffe4d7","#fff2df"],
  ["#a9687c","#c78899","#dda4ae","#f2c0c1","#ffd8c9"],
];

export function corolla(x, y, size, rotation, palette, flatten = 1) {
  const [shadow, under, mid, petal, edge] = palette;
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const tip = i % 3 === 1 ? mid : petal;
    parts.push('<g transform="rotate('+(i*72+4*Math.sin(i*3.2))+')">'+
      '<path d="M0 2C-3 1-9 -3-9 -9Q-10 -15-5.1 -18Q-2.9 -19-.4 -16Q2.3 -19.1 4.6 -18.4Q10 -17 9.4 -11.8Q9 -4 0 2Z" fill="'+under+'"/>'+
      '<path d="M0 1C-3 -.8-8.5 -4.9-8.8 -10Q-9.2 -15.6-5.3 -17.6Q-2.8 -19-.5 -15.5Q2 -19 4.7 -18Q9.8 -16.9 8.9 -11.7Q7.6 -5 .1 1Z" fill="'+tip+'"/>'+
      '<path d="M-8.2 -11.1Q-9.2 -15.4 -5.4 -17Q-3.1 -18.9-.5 -15.5Q-3.2 -16.9 -4.7 -15.9Q-6.6 -14.9 -8.2 -11.1Z" fill="'+edge+'"/>'+
      '<path d="M-.8 -.2Q-3 -5.8-2.6 -10.7M1 -1Q3 -4.6 3.8 -8.3" stroke="'+under+'" fill="none" stroke-width=".61" stroke-linecap="round"/></g>');
  }
  parts.push('<circle r="2.8" fill="'+shadow+'"/><circle r="1.75" fill="#efbd84"/>');
  for (let i = 0; i < 6; i++) {
    const a = (i * 60 + 17) * Math.PI / 180;
    const dx = Math.cos(a) * (i%2 ? 3.5 : 4.8), dy = Math.sin(a) * (i%2 ? 3.5 : 4.8);
    parts.push('<path d="M0 0L'+dx+' '+dy+'" stroke="#e6a57e" stroke-width=".62"/><circle cx="'+dx+'" cy="'+dy+'" r=".87" fill="#fff0b3"/>');
  }
  return '<g transform="translate('+x+' '+y+') rotate('+rotation+') scale('+size/19+' '+size*flatten/19+')">'+parts.join("")+'</g>';
}

function bud(x, y, size, turn, palette) {
  return '<g transform="translate('+x+' '+y+') rotate('+turn+') scale('+size+')"><path d="M0 5Q-6 1-5 -4Q-2-10 1 -10Q6 -7 6 -3Q7 1 0 5Z" fill="'+palette[1]+'"/><path d="M-3 -3Q-5 -7 .7 -9Q2 -9 3 -7Q-.8 -7-3 -3Z" fill="'+palette[3]+'"/><path d="M-4 2Q-2 5 0 6Q4 4 5 .5Q2 3 0 2Q-2 3-4 2Z" fill="#a96e75"/></g>';
}

function floweringTwig(tile) {
  const random = seeded(715 + tile * 213), palette = blossomPalettes[tile];
  const arms = [], flowers = [], buds = [];
  const curveX = random(-11,12);
  arms.push('<path d="M128 251Q'+(114+curveX)+' 182 133 113T'+(123+curveX)+' 26" stroke="#956d66" fill="none" stroke-width="3.5" stroke-linecap="round"/>');
  for (let i = 0; i < 7; i++) {
    const sign = i%2 ? 1 : -1, t = i/6;
    const x0 = 128 + 4*Math.sin(i*.95), y0 = 222 - t*157;
    const x = 128 + sign*(Math.sin(t*Math.PI)*34+35+random(-7,10));
    const y = y0 - random(32,47), bend = x-sign*14;
    arms.push('<path d="M'+x0+' '+y0+'Q'+(x0+sign*21)+' '+(y0-4)+' '+bend+' '+(y+14)+'T'+x+' '+y+'" fill="none" stroke="#a77772" stroke-width="2.6" stroke-linecap="round"/>');
    // Young bronze-green leaves peek between the blossoms, defining each spur.
    if (i%2 === tile%2) {
      arms.push('<g transform="translate('+bend+' '+(y+14)+') rotate('+(sign*54)+')"><path d="M0 0Q-9 -12 0 -30Q10 -15 0 0" fill="'+(tile===2 ? '#8a8069' : '#9a9272')+'"/><path d="M0 0Q1 -17 0 -27" fill="none" stroke="#c9aa85" stroke-width="1.1"/></g>');
    }
    const locations = [
      [x-sign*random(7,15), y+random(6,14), random(17,21), random(.72,1)],
      [x+sign*random(11,20), y+random(-5,6), random(18,24), random(.67,.99)],
      [x-sign*random(1,12), y-random(10,16), random(17,23), random(.80,1)],
    ];
    for (const [fx,fy,r,flatten] of locations) {
      arms.push('<path d="M'+bend+' '+(y+14)+'Q'+x+' '+(y+9)+' '+fx+' '+fy+'" stroke="#b57a7b" stroke-width="1.8" fill="none"/>');
      flowers.push(corolla(fx,fy,r,random(-180,180),palette,flatten));
    }
    buds.push(bud(x+sign*random(19,25), y+random(8,16),random(.54,.90),sign*random(30,62),palette));
    if (i > 0) flowers.push(corolla(x0+sign*random(1,16),y0-random(10,18),random(15,20),random(-180,180),palette,.85));
  }
  flowers.push(corolla(122+curveX,24,15,14,palette,.84));
  return '<g transform="translate(6 12) scale(.95 .93)">'+arms.join("") + flowers.join("") + buds.join("")+'</g>';
}

export function cherryFlowerAtlas() {
  const tiles = [0,1,2].map(i => '<g transform="translate('+(i%2*256)+' '+(Math.floor(i/2)*256)+')">'+floweringTwig(i)+'</g>');
  tiles.push(corolla(384,384,110,-17,blossomPalettes[1]));
  return '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">'+tiles.join("")+'</svg>';
}
