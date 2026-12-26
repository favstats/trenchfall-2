// Fetches the raw CC0 sources Trenchfall 2 is built from. Usage: node fetch-assets.mjs <outDir> [--size]
// 4 connections at most, retries, resumable (finished files are skipped).
import fs from 'node:fs';import path from 'node:path';
const out=process.argv[2],sizeOnly=process.argv.includes('--size');
const UA={'user-agent':'asset-fetch/1.0'};
const MODELS='bolt_action_rifle_7_62 service_pistol stick_grenade old_gas_mask wooden_military_crate old_military_crate cannon_01 dead_tree_trunk dead_tree_trunk_02 vintage_radio_transceiver wooden_lantern_01 tree_stump_01 wine_barrel_01 ornate_medieval_mace hatchet barrel_stove root_cluster_01 metal_jerrycan_green'.split(' ');
const TEX={brown_mud_03:'1k',brown_mud_leaves_01:'1k',muddy_tracks:'1k',burned_ground_01:'1k',excavated_soil_wall:'1k',weathered_brown_planks:'1k',wood_planks_dirt:'1k',rusty_corrugated_iron:'1k',rusty_metal_02:'1k',concrete_wall_006:'1k',church_bricks_03:'1k',rock_wall_08:'1k',mud_cracked_dry_03:'1k',brown_leather:'1k',poly_wool_herringbone:'1k',wool_boucle:'1k',pine_bark:'1k',metal_plate:'1k',fine_grained_wood:'1k',dark_wood:'1k'};
const HDRI={overcast_soil_puresky:'1k',kloppenheim_02_puresky:'1k',qwantani_night_puresky:'1k'};
// MakeHuman packs are read piecemeal with remote_zip.py so only the needed files are transferred
const DIRECT={
 'zip/mpfb.zip':'https://extensions.blender.org/download/sha256:c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad/add-on-mpfb-v2.0.18.zip',
 'zip/ual1.zip':'https://opengameart.org/sites/default/files/universal_animation_librarystandard.zip',
 'zip/ual2.zip':'https://opengameart.org/sites/default/files/universal_animation_library_2standard.zip'};
async function retry(f,n=5){let e;for(let i=0;i<n;i++){try{return await f()}catch(x){e=x;await new Promise(r=>setTimeout(r,800*(i+1)))}}throw e}
async function pool(items,f,n=4){const q=[...items];const bad=[];await Promise.all(Array.from({length:n},async()=>{while(q.length){const it=q.shift();try{await retry(()=>f(it))}catch(e){bad.push([it,e.cause?.code||e.message])}}}));return bad}
const json=u=>fetch(u,{headers:UA,signal:AbortSignal.timeout(20000)}).then(r=>{if(!r.ok)throw Error(r.status);return r.json()});
const jobs=[];
const bad=await pool([...MODELS.map(id=>['m',id]),...Object.keys(TEX).map(id=>['t',id]),...Object.keys(HDRI).map(id=>['h',id]),...Object.keys(DIRECT).map(id=>['d',id])],async([k,id])=>{
 if(k==='d'){const r=await fetch(DIRECT[id],{method:'HEAD',headers:UA,signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error(r.status);jobs.push({p:id,url:DIRECT[id],size:+r.headers.get('content-length')||0});return}
 const j=await json('https://api.polyhaven.com/files/'+id);
 if(k==='m'){const g=j.gltf[id==='bolt_action_rifle_7_62'?'2k':'1k'].gltf;jobs.push({p:`models/${id}/${id}.gltf`,url:g.url,size:g.size});for(const f in g.include)jobs.push({p:`models/${id}/${f}`,url:g.include[f].url,size:g.include[f].size})}
 if(k==='t'){const r=TEX[id];for(const [m,n] of [['Diffuse','diff'],['nor_gl','nor'],['arm','arm']]){const f=j[m]?.[r]?.jpg;if(f)jobs.push({p:`tex/${id}_${n}.jpg`,url:f.url,size:f.size});else console.log('no',m,id)}}
 if(k==='h'){const f=j.hdri[HDRI[id]].hdr;jobs.push({p:`hdri/${id}.hdr`,url:f.url,size:f.size})}
});
if(bad.length)console.log('LOOKUP FAILED',bad);
for(const j of jobs.filter(j=>j.p.startsWith('zip')))console.log(j.p,(j.size/1e6).toFixed(1)+'MB');
console.log('files',jobs.length,'total',(jobs.reduce((a,j)=>a+j.size,0)/1e6).toFixed(0)+'MB');
if(!sizeOnly){const b=await pool(jobs,async j=>{const p=path.join(out,j.p);if(fs.existsSync(p)&&(!j.size||fs.statSync(p).size===j.size))return;fs.mkdirSync(path.dirname(p),{recursive:true});
 const r=await fetch(j.url,{headers:UA,signal:AbortSignal.timeout(240000)});if(!r.ok)throw Error(r.status);fs.writeFileSync(p,Buffer.from(await r.arrayBuffer()))});
 console.log(b.length?['FAILED',b]:'all fetched')}
