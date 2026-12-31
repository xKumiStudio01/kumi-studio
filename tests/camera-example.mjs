// Standalone acceptance run and demo export. Copy the shipped example before
// opening it so that live sync never writes to an installed project.
import {act,evaluate,state,check,psnr,previewFile,exportFile,shotOf,sleep,fails,OUT} from './camera-harness.mjs'
import {cameraExample} from '../packaging/camera-example.mjs'
import {FFPROBE,FFMPEG,ROOT} from './paths.mjs'
import {execFileSync} from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
const program=process.env.VEDIT_TEST_APP
const original=program ? path.join(path.dirname(program),'Guide','Sunset Junction.vedit') : ''
const file=OUT+'/Sunset Junction.vedit'
const movie=OUT+'/Sunset Junction.mp4'
const project=cameraExample()
if(program) {
  fs.copyFileSync(original,file)
  check('packaged example matches source',JSON.stringify(JSON.parse(fs.readFileSync(file)))===JSON.stringify(project))
} else fs.writeFileSync(file,JSON.stringify(project,null,2)+'\n')
await evaluate('(window.confirm=()=>true,1)')
await act('open',file)
const loaded=await state()
check('self-contained example',loaded.media.length===0 && loaded.clips.length===8 && loaded.clips.every(c=>c.kind==='scene' && c.scene.movement))
const replies=execFileSync(process.execPath,[ROOT+'/tests/mcp-test.mjs',JSON.stringify([
  ['run_action',{name:'getCameraPose',args:{id:loaded.clips[2].id,time:8}}],
  ['run_action',{name:'getCameraPresets',args:{}}]
])],{encoding:'utf8',timeout:30000,env:{...process.env,VEDIT_PORT:'3276'}})
check('MCP queries the active rig and presets',/dolly/.test(replies) && /Cinematic orbit/.test(replies) && !/  ERROR/.test(replies))
const page=await evaluate('location.href')
check('running from expected folder',decodeURIComponent(page).toLowerCase().includes((program?path.dirname(program)+'/resources/app':ROOT).replaceAll('\\','/').toLowerCase()))
const heap=()=>evaluate('performance.memory?.usedJSHeapSize')
const mem=[await heap()]
const previews=[]
for(const c of loaded.clips){
  const frame=Math.floor((c.start+c.duration*.5)*24)
  const info=await act('getCameraPose',{id:c.id,time:frame/24})
  check(c.name+' active',info.procedural && !info.warning,info.rig)
  await act('select',[c.id])
  previews.push([frame,await previewFile(frame/24,'demo-'+frame)])
  mem.push(await heap())
}
await act('seek',8)
await act('select',[loaded.clips[2].id])
await evaluate("([...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Clip').click(),1)")
await sleep(200)
await evaluate(`(() => {const panel=document.querySelector('.camera-movement');panel.open=true;return 1})()`)
await sleep(200)
await evaluate(`(() => {const panel=document.querySelector('.camera-movement');panel.scrollIntoView({block:'start'});document.querySelector('.inspector').scrollTop-=42;return 1})()`)
await sleep(200)
await shotOf('junction')
await evaluate(`(() => {const details=[...document.querySelectorAll('.camera-movement details')].find(e=>e.textContent.includes('Path from above'));details.open=true;details.scrollIntoView({block:'center'});return 1})()`)
await sleep(300)
await shotOf('junction-rail')
console.log('Heap samples',JSON.stringify(mem))
const start=Date.now()
await act('exportTo',{path:movie,format:'mp4',width:1280,height:720,fps:24,quality:'high',loudness:null})
const elapsed=(Date.now()-start)/1000
const probe=JSON.parse(execFileSync(FFPROBE,['-v','error','-of','json','-show_streams',movie])).streams.find(s=>s.codec_type==='video')
check('26 seconds / 624 frames / 720p',probe.width===1280&&probe.height===720&&Number(probe.nb_frames)===624,elapsed+' seconds to export, '+probe.nb_frames+' frames')
for(const [frame,pv] of previews){
  const png=exportFile(movie,frame,'render-'+frame)
  const scaled=OUT+'/review-'+frame+'.png'
  execFileSync(FFMPEG,['-y','-v','error','-i',png,'-vf','scale=640:360','-frames:v','1',scaled])
  const score=psnr(pv,scaled)
  check('demo preview vs scaled export at frame '+frame,score>25,score)
}
await act('newProject')
console.log(fails ? fails+' FAILED':'all passed')
process.exit(fails?1:0)
