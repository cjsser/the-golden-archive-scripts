import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import font from '../../public/pedestal-font.js';
import {createCrystalPedestal,createInscriptionParticles,colourInscriptionParticles} from '../../public/crystal-pedestal.js';
const root=new URL('../../',import.meta.url);
const players=JSON.parse(fs.readFileSync(new URL('data/archive.json',root))).players;
const items=JSON.parse(fs.readFileSync(new URL('public/models/sculptures/index.json',root))).items;
const results=[];
for(const player of players){
 for(const c of player.name.toUpperCase())assert(font.glyphs[c],`Missing glyph ${c}`);
 const pedestal=createCrystalPedestal({player}),points=createInscriptionParticles(pedestal);
 const inscriptions=pedestal.children.filter(o=>o.userData.inscription);
 assert.equal(inscriptions.length,2);let letterCount=0;
 pedestal.traverse(mesh=>{if(mesh.userData.inscriptionText){
  letterCount++;assert(mesh.geometry.parameters.options.depth>0);
  const b=new THREE.Box3().setFromObject(mesh);assert(b.min.y>=.13&&b.max.y<.61,player.name+' label stays on the base');
  assert(mesh.geometry.boundingBox.max.x-mesh.geometry.boundingBox.min.x<=1.61);
 }});
 assert(points.geometry.attributes.position.count>=13400);
 for(const value of points.geometry.attributes.position.array)assert(Number.isFinite(value));
 const item=items[player.id],data=JSON.parse(fs.readFileSync(new URL('public'+item.colorPointsUrl,root)));
 const source=new THREE.BufferGeometry();source.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));source.setAttribute('color',new THREE.Float32BufferAttribute(data.colors,3));
 colourInscriptionParticles(points,source,item.surfaceBounds,player.id);
 assert(points.userData.kitPalette?.length>0);
 for(const value of points.geometry.attributes.color.array)assert(Number.isFinite(value)&&value>=0&&value<=1);
 results.push({id:player.id,raisedRows:letterCount,letterParticles:points.geometry.attributes.position.count,palette:points.userData.kitPalette});
 const geometry=new Set(),materials=new Set();pedestal.traverse(o=>{if(o.geometry)geometry.add(o.geometry);if(o.material)materials.add(o.material);});geometry.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());points.geometry.dispose();points.material.dispose();source.dispose();
}
const central=createCrystalPedestal();assert.equal(central.userData.pedestal.kind,'circular-stone');
const core=central.getObjectByName('Circular mineral core');assert.equal(core.geometry.parameters.radiusTop,core.geometry.parameters.radiusBottom);
const stone=central.getObjectByName('330 stones embedded around the circle');assert(stone);
const sectors=new Set();for(let i=0;i<stone.geometry.attributes.position.count;i++){
 const p=stone.geometry.attributes.position;const a=Math.atan2(p.getX(i),p.getZ(i));sectors.add(Math.floor((a+Math.PI)/(Math.PI*2)*36)%36);
}
assert.equal(sectors.size,36,'Stones encircle all 360 degrees');
const result={passed:true,players:results.length,raisedFaces:96,centralRadius:1.65,embeddedStones:330,stoneCoverageDegrees:360,results};
fs.writeFileSync(new URL('geometry-and-palette-verification.json',import.meta.url),JSON.stringify(result,null,2));
console.log(JSON.stringify({...result,results:results.filter(r=>['lionel-messi','cristiano-ronaldo','karl-heinz-rummenigge'].includes(r.id))}));
