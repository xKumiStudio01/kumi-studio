import type { Clip, Project } from '../../shared/project'
import { activeMovement, cameraWarning } from '../../shared/camera'
import { FIELDS, has, movement, PATHS, PRESETS, recipeOf, RIGS, type Movement, type Recipe } from '../../shared/camera-settings'
import { authoredScene, CAM_FIELDS, camProp, cameraPose, sceneAt, type CamField, type SceneSubject } from '../../shared/scene'
import { getPlayhead, getState, commit, setState, setLive } from './store'
import { withCameraAt, withScene, withKeys } from './ops'
import { currentTake, finishTake, monitorClip, reduceKeys, reviewTake, startTake, type Tracks } from './camera-recording'

type Options = Recipe & { subject?: string | null; id?: string; distance?: number; height?: number; live?: boolean }
const storage = 'vedit-camera-presets-v1'
export function cameraPresets(): Record<string,Recipe> {
  const list: Record<string,Recipe> = Object.create(null)
  try {
    const saved = JSON.parse(localStorage.getItem(storage) || '{}')
    for (const [k,v] of Object.entries(saved)) if (!has(PRESETS,k)) list[k] = recipeOf(movement(v as Recipe,true))
  } catch { /* an unreadable library cannot prevent a project opening */ }
  return list
}
export function storePreset(name: string, recipe?: Recipe, previous?: string) {
  const saved = cameraPresets()
  name = String(name || '').trim()
  if (!name || name.length > 60 || has(PRESETS,name)) throw new Error('Choose a new preset name of 1 to 60 characters.')
  if (previous && !has(saved,previous)) throw new Error('Choose one of your own presets to rename.')
  if (recipe) {
    if (has(saved,name) && previous !== name) throw new Error('That preset already exists. Choose a new name.')
    if (!has(RIGS,recipe.rig) || recipe.rig === 'standard') throw new Error('Choose a movement rig to save.')
    if (previous) delete saved[previous]
    saved[name] = recipeOf(movement(recipe,true))
  } else {
    if (!has(saved,name)) throw new Error('Select one of your own presets to delete.')
    delete saved[name]
  }
  localStorage.setItem(storage,JSON.stringify(saved))
  window.dispatchEvent(new Event('camera-presets'))
  return {name,saved:!!recipe}
}
export function cameraInfo(c: Clip, time = getPlayhead().time) {
  const {width,height} = getState().project.settings
  if (!Number.isFinite(time)) throw new Error('Use a time in seconds.')
  const t = Math.max(c.start,Math.min(time,c.start+c.duration))
  const sc = sceneAt(monitorClip(c),t,width/height)
  const m = activeMovement(sc)
  return {rig:m?.rig || 'standard',movement:m,procedural:!!m,baked:!!sc.baked,warning:cameraWarning(sc),
    recording:currentTake()?.shot.id === c.id ? currentTake()?.review ? 'review' : 'recording' : 'off',
    pose:cameraPose(sc.camera,width/height,t-c.start), camera:sc.camera, time:t, id:c.id,
    tracks:CAM_FIELDS.filter(f=>c.keys?.[camProp(f)]?.length)}
}
function editable(c: Clip) {
  if (getState().project.tracks.find(t=>t.id===c.trackId)?.locked) throw new Error('Unlock the shot’s track first.')
  if (currentTake()) throw new Error('Accept or cancel your take first.')
}
function config(c: Clip, options: Options, reset: boolean): Movement {
  const old = activeMovement(c.scene)
  const rig = options.rig ?? old?.rig ?? 'dolly'
  const cam = authoredScene(c,c.start).camera
  const same = !reset && old && rig === old.rig
  return movement({
    ...(same ? old : {}), ...options, rig, subject:options.subject === undefined ? old?.subject || '' : options.subject || '',
    origin:same ? old.origin : c.in, span:same ? old.span : c.duration,
    anchor:same && options.subject === undefined ? old.anchor : [cam.x,cam.y,cam.z]
  },true)
}
export function changeMovement(c: Clip, options: Options, reset = false) {
  editable(c)
  const m = config(c,options,reset)
  const project = getState().project
  let next = withScene(project,new Set([c.id]),sc=>({...sc, movement:m.rig==='standard' ? undefined : m, baked:undefined, exposure:undefined}))
  if (options.distance !== undefined) {
    if (!Number.isFinite(options.distance) || options.distance < .2 || options.distance>2000) throw new Error('Distance must be 0.2 to 2000 metres.')
    next = withCameraAt(next,c.id,{dist:options.distance},c.start)
  }
  if (options.live) setLive(next)
  else commit(next)
  return cameraInfo(next.clips.find(x=>x.id===c.id)!)
}
export const BAKE_LIMIT = 36000
type Bake = { replace?: boolean; simplify?: boolean; tolerance?: number; responseMs?: number }
export async function bake(c: Clip, a: Bake, target?: SceneSubject) {
  editable(c)
  const before = getState().project
  const {fps,width,height} = before.settings
  const m = activeMovement(c.scene)
  if (!target && !m) throw new Error('Choose a movement rig first.')
  if (target && m) throw new Error('Use Bake movement to include the active rig, or reset movement before bakeFollow.')
  if (target?.hidden || (!target && cameraWarning(c.scene!))) throw new Error('Choose a visible target before baking.')
  const fields: readonly CamField[] = target ? ['x','y','z'] : CAM_FIELDS
  const existing = fields.filter(f=>c.keys?.[camProp(f)]?.length)
  if (existing.length && a.replace !== true) throw new Error('Existing '+(target?'target keys':'camera keys')+' ('+existing.join(', ')+'). Pass replace:true to include and replace them.')
  const count = Math.round(c.duration*fps)
  if (count < 1 || !Number.isFinite(count) || count>BAKE_LIMIT) throw new Error('Bake 1 to 36,000 frames at a time. Split longer shots first.')
  const tolerance = a.simplify === false ? 0 : a.tolerance ?? .00001
  if (!Number.isFinite(tolerance) || tolerance<0 || tolerance>1) throw new Error('Tolerance must be 0 to 1.')
  const followKeys = {...c.keys}
  for (const f of ['cam.x','cam.y','cam.z'] as const) delete followKeys[f]
  const shot = target ? {...c,keys:followKeys,scene:{...c.scene!,movement:config({...c,keys:followKeys},{rig:'dolly',follow:true,subject:target.id,responseMs:a.responseMs ?? 150,aim:false},true)}} : c
  const tracks: Tracks = {}
  for (let i=0;i<=count;i++) {
    const t = i/fps
    const cam = sceneAt(shot,c.start+t,width/height).camera
    for (const f of fields) (tracks[f] ||= []).push({t,v:cam[f]})
    if (i && i%300 === 0) {
      setState({status:'Baking camera • '+i+' / '+count})
      await new Promise(resolve=>setTimeout(resolve,0))
      if (getState().project !== before || currentTake()) throw new Error('Shot changed. Bake cancelled.')
    }
  }
  const ids = new Set([c.id])
  let next: Project = before
  let keys = 0
  for (const f of fields) {
    const k = reduceKeys(tracks[f]!,tolerance)
    keys += k.length
    next = withKeys(next,ids,camProp(f),()=>k)
  }
  next = withScene(next,ids,sc=>({...sc,baked:true,movement:undefined,exposure:m?.dof || m?.shutter ? m : sc.exposure}))
  commit(next)
  const text = 'Baked '+keys+' camera keys at '+fps+' fps. Undo restores the original move.'
  setState({status:text})
  return {text,keys,samples:count+1,subject:target?.id || m?.subject}
}
export function cameraCommands(shot: (a: Options)=>Clip, subject: (c: Clip,ref: string)=>SceneSubject) {
  const set = (a: Options, reset=false) => {
    const c = shot(a)
    const opts = {...a,live:false}
    if (a.subject) opts.subject = subject(c,a.subject).id
    if (a.height !== undefined) opts.offsetY = a.height
    return changeMovement(c,opts,reset)
  }
  const query = (a: Options & {time?: number}={})=>cameraInfo(shot(a),a.time)
  return {
    getCameraRig: query, getCameraPose: query,
    setCameraMovement: set, setCameraRig: set, setCameraTarget: set, setCameraSmoothing: set, setCameraFraming: set,
    followSubject: (a: Options) => {
      if (!a?.subject) throw new Error('Choose a subject to follow.')
      return set({follow:true,...a})
    },
    clearCameraMovement: (a: Options={}) => set({id:a.id,rig:'standard'}),
    bakeCameraMovement: (a: Options & Bake={})=>bake(shot(a),a),
    bakeFollow: (a: Options & Bake)=>{const c=shot(a); return bake(c,a,subject(c,a.subject || ''))},
    getCameraPresets: ()=>({builtIn:PRESETS,custom:cameraPresets(),rigs:RIGS,fields:FIELDS,paths:PATHS}),
    applyCameraPreset: (a: Options & {name:string})=>{
      const all = {...PRESETS,...cameraPresets()}
      if (!has(all,a.name)) throw new Error('Unknown camera preset.')
      const c = shot(a)
      const preset = all[a.name]
      return set({...preset,id:c.id,subject:a.subject ?? (activeMovement(c.scene)?.subject || (preset.follow || preset.rig==='orbit' ? c.scene!.subjects.find(s=>!s.hidden)?.id : ''))},true)
    },
    saveCameraPreset: (a: Options & {name:string; recipe?:Recipe; previous?:string})=>storePreset(a.name,a.recipe || activeMovement(shot(a).scene) || {},a.previous),
    deleteCameraPreset: (a: {name:string})=>storePreset(a.name),
    startCameraRecording: (a: Options & {range?:{start:number;end:number}}={})=>{const c=shot(a);editable(c);return startTake(c,a.range)},
    stopCameraRecording: (a: {smoothing?:number;tolerance?:number;accept?:boolean}={})=>{
      const result = reviewTake(a.smoothing,a.tolerance)
      return a.accept ? finishTake(true) : result
    },
    acceptCameraRecording: ()=>finishTake(true), cancelCameraRecording: ()=>finishTake(false)
  }
}
