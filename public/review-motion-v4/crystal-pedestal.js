import * as THREE from 'three';


// Museum-only mineral supports. The trophy's pyrite has cubic, bevelled
// crystals, so the supports use the same habit rather than quartz spikes.
function randomFor(seed) {
  let state = [...String(seed)].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function crystalTemplate() {
  const positions = [], h = .5, a = .455;
  function face(vertices) {
    const v = vertices.map(p => new THREE.Vector3(...p));
    const normal = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
    const center = v.reduce((sum, p) => sum.add(p), new THREE.Vector3());
    if (normal.dot(center) < 0) v.reverse();
    for (let i = 1; i < v.length - 1; i++) for (const p of [v[0], v[i], v[i + 1]]) positions.push(...p);
  }
  for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
    face([[-a,-a],[a,-a],[a,a],[-a,a]].map(([u,v]) => {
      const p = []; p[axis] = sign*h; p[(axis+1)%3] = u; p[(axis+2)%3] = v; return p;
    }));
  }
  for (let axis = 0; axis < 3; axis++) for (const s of [-1,1]) for (const t of [-1,1]) {
    face([[h,a,-a],[a,h,-a],[a,h,a],[h,a,a]].map(([u,v,w]) => {
      const p = []; p[axis] = s*u; p[(axis+1)%3] = t*v; p[(axis+2)%3] = w; return p;
    }));
  }
  for (const x of [-1,1]) for (const y of [-1,1]) for (const z of [-1,1]) {
    face([[x*h,y*a,z*a],[x*a,y*h,z*a],[x*a,y*a,z*h]]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function mineralGeometry({radius, depth, height, count, seed, plaques}) {
  const random = randomFor(seed), source = crystalTemplate();
  const positions = [], colors = [], vertex = new THREE.Vector3();
  const matrix = new THREE.Matrix4(), rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3(), origin = new THREE.Vector3();
  const topRatio = plaques ? .75 : .48;
  for (let i = 0; i < count; i++) {
    const angle = random()*Math.PI*2, crown = plaques && i > count*.76, level = crown ? .86 : random();
    const taper = 1 - (1-topRatio)*level;
    const radial = crown ? Math.sqrt(random())*.95 : .84 + random()*.14;
    const size = (plaques ? .09 : .14) + random()*(plaques ? .17 : .22);
    origin.set(Math.sin(angle)*radius*taper*radial, crown ? .59 : .07 + level*(height-.17), Math.cos(angle)*depth*taper*radial);
    // Leave two polished mineral faces clear for inscriptions, below the feet.
    if (plaques && Math.abs(origin.x)<.9 && Math.abs(origin.z)>.64 && origin.y<.55) continue;
    rotation.setFromEuler(new THREE.Euler((random()-.5)*1.15,random()*Math.PI,(random()-.5)*1.15));
    scale.set(size, size*(.7+random()*.6), size*(.8+random()*.4));
    matrix.compose(origin,rotation,scale);
    const tone = random();
    const color = new THREE.Color().setRGB(.30+tone*.15, .275+tone*.12, .195+tone*.105);
    for (let j = 0; j < source.attributes.position.count; j++) {
      vertex.fromBufferAttribute(source.attributes.position,j).applyMatrix4(matrix);
      // A level underside rests on the floor; the highest facets support the figure.
      vertex.y = THREE.MathUtils.clamp(vertex.y,.012,height);
      positions.push(...vertex); colors.push(color.r,color.g,color.b);
    }
  }
  source.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals(); geometry.computeBoundingBox();
  return geometry;
}

function matrixGeometry(radius,depth,height,seed,plaques) {
  const random = randomFor(seed), segments = 40, vertices = [], triangles = [];
  const rings = plaques ? [[0,.76],[.12,.84],[.33,.79],[.49,.70],[.54,.67]] : [[0,.85],[.17,.95],[.48,.79],[.8,.59],[1,.45]];
  for (const [level, radial] of rings) for (let i=0;i<segments;i++) {
    const a = i/segments*Math.PI*2, irregular = .93+random()*.13;
    let z = Math.cos(a)*depth*radial*irregular;
    if (plaques) z=THREE.MathUtils.clamp(z,-.91,.91);
    vertices.push(Math.sin(a)*radius*radial*irregular,(plaques ? level : level*height),z);
  }
  for (let row=0;row<rings.length-1;row++) for(let i=0;i<segments;i++) {
    const a=row*segments+i,b=row*segments+(i+1)%segments,c=b+segments,d=a+segments;
    triangles.push(a,b,d,b,c,d);
  }
  const top=vertices.length/3; vertices.push(0,plaques ? .54 : height,0);
  for(let i=0;i<segments;i++) triangles.push(top,(rings.length-1)*segments+i,(rings.length-1)*segments+(i+1)%segments);
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setIndex(triangles);
  const flat=g.toNonIndexed();g.dispose();flat.computeVertexNormals();return flat;
}

function inscription(player,reflection) {
  const color=document.createElement('canvas'),relief=document.createElement('canvas');
  color.width=relief.width=1024;color.height=relief.height=256;
  const c=color.getContext('2d'),b=relief.getContext('2d');
  c.scale(2/3,2/3);b.scale(2/3,2/3);
  const wash=c.createLinearGradient(0,0,0,384);wash.addColorStop(0,'#aaa28c');wash.addColorStop(.5,'#817b6a');wash.addColorStop(1,'#a19a85');
  c.fillStyle=wash;c.fillRect(0,0,1536,384);b.fillStyle='#b0b0b0';b.fillRect(0,0,1536,384);
  const name=player.name.toLocaleUpperCase('en');
  let fontSize=100;c.font=`500 ${fontSize}px Georgia, serif`;
  while(c.measureText(name).width>1390){fontSize-=2;c.font=`500 ${fontSize}px Georgia, serif`;}
  const rows=player.years.length>4 ? [player.years.slice(0,4),player.years.slice(4)] : [player.years];
  function carve(text,y,font) {
    for(const context of [c,b]){context.textAlign='center';context.font=font;}
    // The light lower lip and dark cavity complement the physical bump recess.
    c.fillStyle='#c2bba5';c.fillText(text,768,y+2);
    c.fillStyle='#25251f';c.fillText(text,768,y);
    b.fillStyle='#161616';b.fillText(text,768,y);
  }
  carve(name,rows.length===2?136:153,`500 ${fontSize}px Georgia, serif`);
  rows.forEach((years,i)=>carve(years.join('  ·  '),rows.length===2?235+i*67:258,'54px Arial, sans-serif'));
  const map=new THREE.CanvasTexture(color);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  const bumpMap=new THREE.CanvasTexture(relief);bumpMap.anisotropy=4;
  const material=new THREE.MeshStandardMaterial({map,bumpMap,bumpScale:.014,metalness:.68,roughness:.31,envMap:reflection,envMapIntensity:.55});
  const root=new THREE.Group();root.name=`Engraved mineral face / ${player.name} / ${player.years.join(', ')}`;
  const back=new THREE.Mesh(crystalTemplate(),new THREE.MeshStandardMaterial({color:0x77715f,metalness:.85,roughness:.25,envMap:reflection,envMapIntensity:.55}));
  back.scale.set(1.85,.47,.14);root.add(back);
  const lettering=new THREE.Mesh(new THREE.PlaneGeometry(1.70,.425),material);lettering.position.z=.0705;root.add(lettering);
  root.userData.inscription={name:player.name,years:[...player.years]};return root;
}

function circularStoneBase(reflection) {
  const group=new THREE.Group();group.name='Circular trophy base / embedded stone surround';
  const core=new THREE.Mesh(new THREE.CylinderGeometry(1.65,1.65,.88,128),new THREE.MeshStandardMaterial({color:0x41423c,metalness:.7,roughness:.26,envMap:reflection,envMapIntensity:.65}));
  core.position.y=.50;core.name='Circular mineral core';group.add(core);
  const random=randomFor('circular-stone-surround'),source=crystalTemplate(),positions=[],colors=[];
  const matrix=new THREE.Matrix4(),rotation=new THREE.Quaternion(),origin=new THREE.Vector3(),scale=new THREE.Vector3(),v=new THREE.Vector3();
  // Staggered courses completely encircle the wall; every stone intersects
  // the circular core rather than sitting as a loose pile beneath the trophy.
  for(let row=0;row<5;row++)for(let i=0;i<66;i++){
    const angle=(i+(row%2)*.5)/66*Math.PI*2+(random()-.5)*.013;
    const radius=1.64+(random()-.5)*.07;
    origin.set(Math.sin(angle)*radius,.115+row*.169+(random()-.5)*.035,Math.cos(angle)*radius);
    scale.set(.18+random()*.10,.17+random()*.085,.19+random()*.12);
    rotation.setFromEuler(new THREE.Euler((random()-.5)*.65,angle+(random()-.5)*.55,(random()-.5)*.55));
    matrix.compose(origin,rotation,scale);
    const tone=random(),color=new THREE.Color().setRGB(.27+tone*.19,.255+tone*.17,.205+tone*.12);
    for(let j=0;j<source.attributes.position.count;j++){
      v.fromBufferAttribute(source.attributes.position,j).applyMatrix4(matrix);v.y=THREE.MathUtils.clamp(v.y,.025,.91);
      positions.push(...v);colors.push(color.r,color.g,color.b);
    }
  }
  source.dispose();const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
  const stones=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,metalness:.9,roughness:.20,envMap:reflection,envMapIntensity:.8}));
  stones.name='330 stones embedded around the circle';group.add(stones);
  const edgeMaterial=new THREE.MeshStandardMaterial({color:0x9c9277,metalness:.95,roughness:.18,envMap:reflection,envMapIntensity:.65});
  for(const y of [.055,.94]){
    const edge=new THREE.Mesh(new THREE.TorusGeometry(1.65,.018,6,128),edgeMaterial);edge.rotation.x=Math.PI/2;edge.position.y=y;group.add(edge);
  }
  group.userData.pedestal={kind:'circular-stone',height:.958,playerId:null};return group;
}

export function createCrystalPedestal({player=null,reflection=null}={}) {
  if(!player)return circularStoneBase(reflection);
  const group=new THREE.Group();group.name=`Crystal pedestal / ${player.name}`;
  const config={radius:1.23,depth:1.11,height:.70,count:560,seed:player.id,plaques:true};
  const matrix=new THREE.Mesh(matrixGeometry(config.radius,config.depth,config.height,config.seed,config.plaques),new THREE.MeshStandardMaterial({color:new THREE.Color().setRGB(.14,.132,.105),metalness:.86,roughness:.26,envMap:reflection,envMapIntensity:.7}));
  matrix.name='Shadowed mineral matrix';group.add(matrix);
  const crystals=new THREE.Mesh(mineralGeometry(config),new THREE.MeshStandardMaterial({vertexColors:true,metalness:1,roughness:.155,envMap:reflection,envMapIntensity:.85}));
  crystals.name='Intergrown bevelled pyrite crystals';group.add(crystals);
  if(player) {
    const front=inscription(player,reflection),back=front.clone(true);
    front.position.set(0,.365,.955);back.position.set(0,.365,-.955);back.rotation.y=Math.PI;
    group.add(front,back);
  }
  group.userData.pedestal={kind:'pyrite',height:config.height,playerId:player?.id||null};return group;
}
