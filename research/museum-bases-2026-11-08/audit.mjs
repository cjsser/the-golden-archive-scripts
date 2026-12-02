import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createCrystalPedestal} from '../../public/crystal-pedestal.js';
import {MeshSurfaceSampler} from 'three/addons/math/MeshSurfaceSampler.js';

// Geometry audit only. Raster inscriptions are checked in the real browser.
const noop=()=>{};
globalThis.document={createElement:()=>({getContext:()=>({scale:noop,createLinearGradient:()=>({addColorStop:noop}),fillRect:noop,fillText:noop,measureText:t=>({width:t.length*55})})})};
const players=JSON.parse(fs.readFileSync(new URL('../../data/archive.json',import.meta.url))).players;
let triangles=0, sampleCount=0;
for(const player of players){
 const base=createCrystalPedestal({player});
 const bounds=new THREE.Box3().setFromObject(base);
 assert(bounds.min.y>=0 && bounds.max.y<=.701,player.name+' pedestal height');
 const inscriptions=base.children.filter(o=>o.userData.inscription);
 assert.equal(inscriptions.length,2);
 for(const p of inscriptions){assert.equal(p.userData.inscription.name,player.name);assert.deepEqual(p.userData.inscription.years,player.years);assert(new THREE.Box3().setFromObject(p).max.y<.61);}
 base.traverse(o=>{if(o.geometry){
  const a=o.geometry.attributes.position.array;assert(Array.from(a).every(Number.isFinite));triangles+=(o.geometry.index?.count||a.length/3)/3;
  const sampler=new MeshSurfaceSampler(o).build(),v=new THREE.Vector3();
  for(let i=0;i<30;i++){sampler.sample(v);assert(v.toArray().every(Number.isFinite));sampleCount++;}
 }});
}
const center=createCrystalPedestal(),box=new THREE.Box3().setFromObject(center);
assert(box.min.y===0&&Math.abs(box.max.y-1.23)<.0001);
const result={playerBases:players.length,engravedFaces:players.length*2,playerBaseTop:.7,inscriptionsBelow:.61,centralBounds:{min:box.min.toArray(),max:box.max.toArray()},playerBaseTriangles:triangles,finiteParticleSamples:sampleCount,allChecksPassed:true};
fs.writeFileSync(new URL('./geometry-verification.json',import.meta.url),JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
