import { useEffect, useMemo, useRef, useState } from 'react'
import type { Clip, Project } from '../../../shared/project'
import { activeMovement, cameraWarning } from '../../../shared/camera'
import { FIELDS, movement, PATHS, PRESETS, recipeOf, RIGS, type Movement, type Rig, type Setting } from '../../../shared/camera-settings'
import { authoredScene, cameraPose, sceneAt, subjectName } from '../../../shared/scene'
import { commands, setCamera } from '../actions'
import { BAKE_LIMIT, cameraPresets, changeMovement, storePreset } from '../camera-actions'
import { useTake } from '../camera-recording'
import { engine } from '../engine'
import { commit, getState, setState } from '../store'
import { Slider } from './Inspector'

function Overview({clip,at}:{clip:Clip;at:number}) {
  const {width,height} = getState().project.settings
  const aspect = width/height
  const path = useMemo(()=>{
    const sample = (time:number) => cameraPose(sceneAt(clip,clip.start+time,aspect).camera,aspect,time)
    const times = [...new Set(Object.entries(clip.keys || {}).flatMap(([k,v])=>k.startsWith('cam.') ? v!.map(q=>q.t) : []))].filter(t=>t>=0 && t<=clip.duration).sort((a,b)=>a-b)
    const line = Array.from({length:81},(_,i)=>sample(clip.duration*i/80))
    const keys = times.filter((_,i)=>i%Math.ceil(times.length/100)===0).map(t=>({t,...sample(t)}))
    const xs = line.map(p=>p.pos[0]), zs = line.map(p=>p.pos[2])
    const left=Math.min(...xs), right=Math.max(...xs), near=Math.max(...zs), far=Math.min(...zs)
    const scale = Math.min(220/Math.max(1,right-left),105/Math.max(1,near-far))
    return {line,keys,x:(x:number)=>125+(x-(left+right)/2)*scale,z:(z:number)=>68+(z-(near+far)/2)*scale}
  },[clip,aspect])
  const {line,keys,x,z}=path
  const p = cameraPose(sceneAt(clip,at,aspect).camera,aspect,at-clip.start)
  const cross = x(p.pos[0]), down = z(p.pos[2])
  return <>
    <svg className="camera-map" viewBox="0 0 250 136" aria-label="Camera path from above">
      <polyline fill="none" stroke="var(--accent)" strokeWidth="2" points={line.map(q=>x(q.pos[0])+','+z(q.pos[2])).join(' ')}/>
      {line.map((q,i)=>i%10===0 && <line key={i} x1={x(q.pos[0])} y1={z(q.pos[2])} x2={x(q.pos[0])+q.f[0]*9} y2={z(q.pos[2])+q.f[2]*9} stroke="#86b9e8"/>)}
      {keys.map(q=><circle key={q.t} cx={x(q.pos[0])} cy={z(q.pos[2])} r="4" stroke="#121922" fill={Math.abs(at-clip.start-q.t)<.01?'#ffcd70':'white'} onClick={()=>engine.seek(clip.start+q.t)}><title>{(q.t+clip.start).toFixed(3)} s</title></circle>)}
      <path d={`M ${cross} ${down} l ${17*(p.f[0]+p.r[0]*p.tanH)} ${17*(p.f[2]+p.r[2]*p.tanH)} l ${-34*p.r[0]*p.tanH} ${-34*p.r[2]*p.tanH} Z`} fill="#ffce6f99" pointerEvents="none"/>
    </svg>
    <p>Click a dot to go to a key. Adjust the camera sliders below to edit it. Gold shows the view direction.</p>
    <button onClick={()=>setCamera({id:clip.id,time:at,key:true,...authoredScene(clip,at).camera})}>Add camera point here</button>
  </>
}

export function CameraMovement({clip,at}:{clip:Clip;at:number}) {
  const sc=clip.scene!, id=clip.id, take=useTake()
  const [open,show]=useState(false)
  const [map,showMap]=useState(false)
  const [library,refresh]=useState(cameraPresets)
  const [preset,choose]=useState('')
  const [name,rename]=useState('')
  const [confirm,ask]=useState(false)
  const [tolerance,tol]=useState(.00001)
  const [smooth,setSmooth]=useState(0)
  const [start,from]=useState<number>()
  const [end,to]=useState<number>()
  const [error,warn]=useState('')
  const before=useRef<Project | null>(null)
  const active=activeMovement(sc)
  const m=active || movement(undefined)
  const rig=m.rig
  const frames=Math.round(clip.duration*getState().project.settings.fps)
  const own=library[preset]
  useEffect(()=>{
    const sync=()=>refresh(cameraPresets())
    window.addEventListener('camera-presets',sync)
    return ()=>window.removeEventListener('camera-presets',sync)
  },[])
  useEffect(()=>{ if (take) show(true) },[take])
  const run=async (fn:()=>unknown)=>{
    try { warn(''); await fn() }
    catch(e){ const message=(e as Error).message; warn(message);setState({status:message}) }
  }
  const change=(opts:Partial<Movement>)=>run(()=>{ choose(''); changeMovement(clip,opts) })
  const slider=(k:Setting)=>{
    const [label,min,max,step,,unit,hint]=FIELDS[k]
    return <Slider key={k} label={label} min={min} max={max} step={step} hint={hint}
      value={m[k]} show={Number(m[k].toFixed(3))+unit} onLive={v=>run(()=>{
        before.current ||= getState().project
        choose('')
        changeMovement(clip,{[k]:step===1 ? Math.round(v):v,live:true})
      })} onDone={()=>{
        if (before.current && before.current!==getState().project) commit(getState().project,before.current)
        before.current=null
      }} onReset={()=>change({[k]:movement({rig})[k]})}/>
  }
  const toggle=(k:keyof Movement,label:string)=><label className="camera-check"><input type="checkbox" checked={!!m[k]} onChange={e=>change({[k]:e.target.checked})}/>{label}</label>
  const flight=rig==='drone'||rig==='fpv'
  const tripod=rig==='tripod'
  const operator=['steadicam','shoulder','handheld','vehicle'].includes(rig)
  const tracking=m.subject && m.aim
  const warning=cameraWarning(sc)
  const range={start:start??clip.start,end:end??clip.start+clip.duration}
  return <details className="camera-movement" open={open} onToggle={e=>show(e.currentTarget.open)}>
    <summary>CAMERA MOVEMENT <b>{take ? take.review?'Review':'● REC':active?RIGS[rig]:sc.baked?'Baked':'Standard'}</b></summary>
    {open && <>
      {error && <p role="alert">{error}</p>}
      {take ? <>
        <p>{take.review?'Play to review. Accept writes only the tracks you operated in this range.':'Recording • Drag to turn, Shift + drag to move, wheel to zoom.'}</p>
        {take.review && <Slider label="Smooth take" min={0} max={1} step={.05} value={smooth} show={smooth.toFixed(2)} onLive={setSmooth} onDone={()=>{}}/>}
        <div className="insp-row">
          {take.review ? <>
            <button onClick={()=>run(()=>commands.stopCameraRecording({smoothing:smooth,tolerance}))}>Reprocess</button>
            <button className="camera-accept" onClick={()=>run(()=>commands.acceptCameraRecording())}>Accept take</button>
          </>:<button className="camera-stop" onClick={()=>run(()=>commands.stopCameraRecording({tolerance}))}>Stop recording</button>}
          <button className="camera-cancel" onClick={()=>run(()=>commands.cancelCameraRecording())}>Cancel take</button>
        </div>
      </>:<>
        <label className="insp-row"><span>Rig</span>
          <select aria-label="Camera rig" value={rig} onChange={e=>change({rig:e.target.value as Rig})}>
            {Object.entries(RIGS).map(([v,n])=><option key={v} value={v}>{n}</option>)}
          </select>
        </label>
        <label className="insp-row"><span>Preset</span>
          <select aria-label="Movement preset" value={preset} onChange={e=>{
            const n=e.target.value
            choose(n);rename(n)
            if(n) void run(()=>commands.applyCameraPreset({id,name:n}))
          }}>
            <option value="">Custom</option>
            {Object.keys({...PRESETS,...library}).map(n=><option key={n}>{n}</option>)}
          </select>
        </label>
        {!active && <p>Choose a rig to follow a subject, smooth a move or add drift. Standard uses your camera keys as drawn.</p>}
        {active && <>
          <label className="insp-row"><span>Target</span><select aria-label="Target subject" value={m.subject} onChange={e=>change({subject:e.target.value})}>
            <option value="">None</option>
            {sc.subjects.map(s=><option key={s.id} value={s.id}>{subjectName(s,sc.subjects)}{s.hidden?' (hidden)':''}</option>)}
          </select></label>
          {warning && <p role="alert">{warning}</p>}
          {m.subject && <>
            {!tripod && toggle('follow','Follow position')}
            {toggle('aim','Keep subject framed')}
            {!tripod && toggle('relative','Turn with subject')}
            {!tripod && <div className="insp-row">{['Behind','Front','Left','Right'].map((n,i)=><button key={n} onClick={()=>change({follow:true,relative:true,bearing:[180,0,-90,90][i]})}>{n}</button>)}</div>}
            {tracking && <div className="insp-row">{['Centre','Left ⅓','Right ⅓','Upper ⅓'].map((n,i)=><button key={n} onClick={()=>change({frameX:[.5,1/3,2/3,.5][i],frameY:i===3 ? 1/3:.5})}>{n}</button>)}</div>}
          </>}
          {slider('responseMs')}
          {slider('smoothing')}
          {m.subject && slider('lookAhead')}
          {operator && slider('drift')}
          {!tripod && <>
            {['orbit','crane','drone'].includes(rig) && slider('sweep')}
            {['orbit','crane','drone','fpv'].includes(rig) && slider('lift')}
            {!['orbit','crane','vehicle'].includes(rig) && slider('travel')}
            {flight && <>{slider('speed')}{slider('radius')}{!m.horizon && slider('bank')}</>}
            {rig==='dolly' && toggle('zoom','Dolly zoom')}
          </>}
          {toggle('horizon','Level horizon')}
          {!tripod && toggle('avoid','Avoid obstacles')}
          {m.avoid && slider('clearance')}
          <details><summary>Response and path</summary>
            {slider('weight')}{slider('damping')}{slider('maxTurn')}{slider('angular')}{slider('delay')}
            {operator && <>{slider('stabilisation')}{slider('frequency')}{slider('seed')}</>}
            {!tripod && <>
              <label className="insp-row"><span>XYZ rail</span><select value={m.path} onChange={e=>change({path:e.target.value as Movement['path']})}>
                {Object.entries(PATHS).map(([k,v])=><option key={k} value={k}>{v}</option>)}
              </select></label>
              {toggle('constant','Even speed along rail')}{slider('maxSpeed')}
              {slider('ramp')}{slider('bearing')}{slider('offsetX')}{slider('offsetY')}{slider('offsetZ')}
              <p>Distance sets the arm or radius. Orbit adds to the bearing. Sweep and lift run over the original shot.</p>
            </>}
            {tracking && <>{slider('frameX')}{slider('frameY')}</>}
          </details>
          <details><summary>Optics and exposure</summary>
            {slider('sensor')}{toggle('dof','Depth of field')}
            {m.dof && <>{slider('aperture')}{slider('breathing')}{m.subject && toggle('autofocus','Focus on subject')}
              {!(m.subject && m.autofocus) && <>{slider('focus')}{slider('endFocus')}</>}</>}
            {slider('shutter')}
            {(m.dof || m.shutter>0) && <>{slider('samples')}<p>Multi-sampling slows preview and export. Turn depth of field off and set Shutter to 0 for sharp reference frames.</p></>}
          </details>
        </>}
        <label className="insp-row"><span>Lens</span><select aria-label="Focal length" value="" onChange={e=>run(()=>setCamera({id,time:at,lens:Number(e.target.value)}))}>
          <option value="">Choose focal length</option>{[14,18,24,28,35,40,50,65,85,100,135,200].map(n=><option key={n} value={n}>{n} mm</option>)}
        </select></label>
        <details onToggle={e=>showMap(e.currentTarget.open)}><summary>Path from above</summary>
          {map && <Overview clip={clip} at={at}/>}
        </details>
        <details><summary>Recording range and key reduction</summary>
          <p>Timeline seconds. Recording replaces the operated tracks within this range. Undo restores the previous take.</p>
          <div className="insp-row">{(['start','end'] as const).map(k=><label key={k}>{k} <input type="number" step="any" value={range[k]} onChange={e=>(k==='start'?from:to)(e.target.valueAsNumber)}/></label>)}</div>
          <label>Max error <input type="number" min="0" max="1" step=".001" value={tolerance} onChange={e=>tol(e.target.valueAsNumber)}/></label>
          <p>Metres, degrees or mm per track. Zero keeps all changes.</p>
        </details>
        <div className="insp-row">
          <button className="camera-record" onClick={()=>run(()=>{setSmooth(0);return commands.startCameraRecording({id,range})})}>Record movement</button>
          {active && <button className="camera-bake" onClick={()=>ask(true)}>Bake movement</button>}
        </div>
        {confirm && active && <div className="camera-confirm">
          {frames>BAKE_LIMIT ? <p>Split at 36,000 frames or less. Each piece keeps its original movement.</p> : <>
            <p>Combine the rig with your animation and replace all camera keys for {frames} frames? Subject keys stay. Undo restores the rig.</p>
            <button className="camera-replace" onClick={()=>run(async()=>{await commands.bakeCameraMovement({id,replace:true,tolerance});ask(false)})}>Replace camera keys</button>
          </>}
          <button onClick={()=>ask(false)}>Cancel</button>
        </div>}
        <details><summary>Save and manage presets</summary>
          <div className="insp-row"><input placeholder="New preset name" value={name} maxLength={60} onChange={e=>rename(e.target.value)}/>
            <button disabled={!active} onClick={()=>run(()=>{storePreset(name,m);choose(name.trim())})}>{preset?'Save a copy':'Save preset'}</button>
            {own && <>
              <button onClick={()=>run(()=>{storePreset(name,own,preset);choose(name.trim())})}>Rename</button>
              <button onClick={()=>run(()=>{storePreset(preset);choose('');rename('')})}>Delete preset</button>
            </>}
          </div>
          <p>Copy a recipe to share it, or paste one and give it a name.</p>
          <textarea key={JSON.stringify(recipeOf(m))} aria-label="Preset JSON" defaultValue={JSON.stringify(recipeOf(m))}/>
          <button onClick={e=>{const raw=e.currentTarget.parentElement!.querySelector('textarea')!.value; void run(()=>{storePreset(name,JSON.parse(raw));choose('')})}}>Import recipe</button>
        </details>
        {(active || sc.exposure) && <button onClick={()=>change({rig:'standard'})}>Reset movement</button>}
      </>}
    </>}
  </details>
}
