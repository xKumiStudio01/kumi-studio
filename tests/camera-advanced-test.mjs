import {act,evaluate,state,check,refused,psnr,previewFile,exportFile,sleep,fails,OUT} from './camera-harness.mjs'
import {FFPROBE} from './paths.mjs'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
await evaluate('(window.confirm=()=>true,1)')
const fresh=async (fps=30,width=640,height=360)=>{
  await act('newProject')
  await act('setSettings',{width,height,fps})
}
const same=(a,b)=>Object.keys(a).every(k=>Math.abs(a[k]-b[k])<1e-7)
const pose=(id,time)=>act('getCameraPose',{id,time})
for (const fps of [23.976,24,25,29.97,30,50,59.94,60]){
  await fresh(fps)
  const {id}=await act('addScene',{time:0,duration:3,camera:{shake:.8}})
  await act('setCameraMovement',{id,rig:'orbit',sweep:350,subject:'s1',responseMs:110})
  await act('setSubjectPath',{id,subject:'s1',points:[{time:0,z:0},{time:2.5,z:4}]})
  const t=Math.round(fps*2)/fps
  const p=(await pose(id,t)).camera
  await act('razor',{id,time:Math.round(fps*1.25)/fps})
  const right=(await state()).clips.find(x=>x.start>0)
  check('split at '+fps,same(p,(await pose(right.id,t)).camera))
  await act('bakeCameraMovement',{id:right.id,simplify:false})
  check('bake at '+fps,same(p,(await pose(right.id,t)).camera))
}
await fresh()
let {id}=await act('addScene',{time:0,duration:3,camera:{orbit:0,rise:0,dist:9},subjects:[{kind:'person'},{kind:'wall',z:4}]})
const set=opts=>act('setCameraMovement',{id,...opts})
await set({rig:'dolly',subject:'s1',avoid:true,clearance:.3})
check('obstruction shortens arm',(await pose(id,1)).pose.pos[2]<3.6)
await set({avoid:false})
check('fly through enabled',(await pose(id,1)).pose.pos[2]>8.9)
await act('setCameraPath',{id,points:[{time:0,x:0,z:0,orbit:0},{time:1,x:4,z:0,orbit:120},{time:2,x:4,z:4}]})
await set({subject:null,path:'linear',responseMs:0,maxTurn:30,maxSpeed:2})
const limited=(await pose(id,1)).camera
check('rail and turn limits',Math.abs(limited.x-2)<.001&&Math.abs(limited.orbit-30)<.001,JSON.stringify(limited))
await set({path:'curve',constant:true,maxTurn:0,maxSpeed:0})
const curve=(await pose(id,.5)).camera
check('curve through elbows',curve.z<-.01)
await act('setCameraPath',{id,points:[{time:1,x:10}]})
check('edited rail invalidates arc length cache',Math.abs((await pose(id,.5)).camera.x-curve.x)>1)
await act('setCamera',{id,reset:true,orbit:0,lens:85,dist:8,rise:9})
await act('removeSubject',{id,subject:'s2'})
await act('addSubject',{id,kind:'box',z:3,x:.55})
const sharp=await previewFile(.5,'sharp')
await set({rig:'dolly',dof:true,aperture:.8,focus:8,endFocus:5,samples:8})
const blurred=await previewFile(.5,'focus')
check('thin lens changes rendered pixels',psnr(sharp,blurred)<45,psnr(sharp,blurred))
await set({breathing:1})
check('focus pull changes field of view',(await pose(id,2)).camera.lens>(await pose(id,.5)).camera.lens)
await set({rig:'orbit',sweep:270,shutter:0})
const frozen=await previewFile(1.5,'instant')
await set({shutter:270,samples:4})
const motion=await previewFile(1.5,'shutter')
check('shutter changes rendered pixels',psnr(frozen,motion)<45,psnr(frozen,motion))
const video=OUT+'/optics.mov'
await act('exportTo',{path:video,preset:'Master',range:{start:1.4,end:1.7},loudness:null})
const score=psnr(motion,exportFile(video,3,'exposure'))
check('optical exposure matches preview',score>30,score)
await set({shutter:0})
await act('sequenceFromClips',{ids:[id],name:'Orbit'})
const nested=OUT+'/nested.mov'
await act('exportTo',{path:nested,preset:'Master',loudness:null,range:{start:1,end:2}})
const nestScore=psnr(await previewFile(1.5,'nest'),exportFile(nested,15,'nest'))
check('nested sequence',nestScore>30,nestScore)
await fresh()
;({id}=await act('addScene',{duration:1800,time:0,subjects:Array.from({length:40},(_,i)=>({kind:i?'box':'person',x:i%10,z:-Math.floor(i/10)*2}))}))
const bench=async label=>{
  const result=await evaluate(`(async()=>{const run=window.__vedit.run;let value;const t=performance.now();for(let i=0;i<600;i++) value=await run('getCameraPose',{id:'${id}',time:(i*397.33)%1800});return [performance.now()-t,value.camera.x,performance.memory?.usedJSHeapSize]})()`)
  check('600 random seeks • '+label,Number.isFinite(result[1]),JSON.stringify(result))
}
await bench('standard')
await set({rig:'handheld'})
await bench('handheld')
for(let i=1;i<=12;i++) await act('setSubjectPath',{id,subject:'s'+i,points:[{time:0,x:0},{time:1795,x:30}]})
await set({rig:'steadicam',subject:'s1',follow:true})
await bench('40 objects / 12 moving / follow')
await act('setCameraPath',{id,points:[{time:0,x:0,z:0},{time:900,x:55,z:15},{time:1799,x:120,z:5}]})
await set({path:'curve',constant:true,smoothing:.9})
await bench('smoothed spline')
check('long bake guard',/36,000/.test(await refused('bakeCameraMovement',{id,replace:true})))
const file=OUT+'/resource.vedit'
await act('saveTo',file)
const heap=[]
for(let i=0;i<8;i++){
  await act('newProject');await act('open',file)
  await pose(id,1470)
  heap.push(await evaluate('performance.memory?.usedJSHeapSize'))
}
check('eight reopens preserve scene',(await state()).clips.length===1 && (await state()).clips[0].scene.subjects.length===40,JSON.stringify(heap))
const malformed=JSON.parse(fs.readFileSync(file))
malformed.clips[0].scene.movement={rig:'handheld',responseMs:'no',samples:-5,subject:3,anchor:[null]}
fs.writeFileSync(OUT+'/bad.vedit',JSON.stringify(malformed))
await act('open',OUT+'/bad.vedit')
const repair=await pose(id,1)
check('invalid project settings use safe defaults',repair.movement.samples===6&&Object.values(repair.camera).every(Number.isFinite))
await fresh()
;({id}=await act('addScene',{time:0,duration:125}))
await set({rig:'orbit',sweep:180})
const start=Date.now()
const long=await act('bakeCameraMovement',{id,simplify:true})
check('past 3600 frames',long.samples===3751 && long.keys<long.samples,JSON.stringify([long.keys,Date.now()-start]))
for(const w of [1920,3840]){
  await fresh(24,w,w*9/16)
  const newShot=await act('addScene',{time:0,duration:.5})
  await act('setCameraMovement',{id:newShot.id,rig:'handheld'})
  const path=OUT+'/size'+w+'.mp4'
  const t=Date.now()
  await act('exportTo',{path,preset:w===1920?'YouTube 1080p':'YouTube 4K',loudness:null})
  const elapsed=Date.now()-t
  const stream=JSON.parse(execFileSync(FFPROBE,['-v','error','-of','json','-show_streams',path])).streams.find(s=>s.codec_type==='video')
  check('12 procedural frames at '+w,stream.width===w && Number(stream.nb_frames)===12,elapsed+' ms')
}
await act('newProject')
console.log(fails ? fails+' FAILED':'all passed')
process.exit(fails?1:0)
