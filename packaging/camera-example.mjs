// A small street set made entirely of the editor's own primitives. Nothing to relink.
export function cameraExample() {
  const tracks = ['V1','V2','V3','A1','A2','A3'].map(id=>({
    id, name:id, kind:id[0]==='V'?'video':'audio', hidden:false, muted:false, locked:false
  }))
  const project = { format:'vedit',version:1,name:'Sunset Junction',settings:{width:1280,height:720,fps:24},media:[],tracks,clips:[] }
  const gold='#ffba36', dark='#243947', ivory='#fff0ca', clay='#d77755', blue='#437282', tree='#30796d'
  const part = (at,size,color,shape='box')=>({at,size,color,shape})
  const road = [part([0,.015,0],[100,.03,8],dark)]
  for(let x=-39;x<40;x+=4) road.push(part([x,.035,0],[2,.01,.1],ivory))
  for(const z of [-3.8,3.8]) road.push(part([0,.035,z],[100,.01,.08],gold))
  for(let z=-3.1;z<3.5;z+=.8) road.push(part([9,.05,z],[2,.01,.4],ivory))
  const station = [
    part([0,1.6,0],[8,3.2,4],ivory),part([0,3.2,1.1],[9,.3,7],clay),
    part([0,1.55,2],[6,2.4,.1],dark),part([0,2.2,2.08],[5.9,.65,.08],blue),
    part([0,4.9,-.2],[1.9,3.5,1.9],clay),part([0,6.7,-.2],[2.4,.18,2.4],ivory),
    part([0,7.7,-.2],[.08,2,.08],dark),part([.65,8.3,-.2],[1.24,.65,.05],gold)
  ]
  for(const x of [-3.8,-1.25,1.25,3.8]) station.push(part([x,1.52,4],[.13,3.04,.13],clay))
  const horizon=[]
  for(let i=0;i<13;i++) {
    const x=i*9-54,h=5+((i*19)%11)
    horizon.push(part([x,h*.5,-28],[8,h,7],['#aa7868','#588b94','#bd9574'][i%3]))
    horizon.push(part([x,h,-28],[8.3,.34,7.3],ivory))
    horizon.push(part([x,h-1.5,-24.47],[6,.7,.1],dark))
    horizon.push(part([x,2,-48],[18,22+i%4*5,18],'#7b99a4','cone'))
  }
  const boulevard=[]
  for (const x of [-21,-14,-7,0,16,23,30]) {
    boulevard.push(part([x,1.55,-5.6],[.13,3.1,.13],dark))
    boulevard.push(part([x,3.1,-5.6],[.38,.58,.38],ivory))
    boulevard.push(part([x,3.44,-5.6],[.46,.12,.46],dark))
  }
  const pave=[part([0,.025,-5.75],[92,.05,3.4],'#efc99a'),part([0,.025,5.75],[92,.05,3.4],'#efc99a')]
  const subject = (name,kind,color,x,z,turn=0,size=1,parts)=>({name,kind,color,x,y:.05,z,turn,size,parts})
  const custom = (name,parts,x=0,z=0)=>({...subject(name,'custom',ivory,x,z,0,1,parts),y:0})
  const set=[custom('Highway',road),custom('Sidewalks',pave),custom('Station',station,9,-11),custom('Skyline',horizon),custom('Street lamps',boulevard)]
  for(const x of [-27,-20,-13,-6,1,17,24,31]) {
    set.push(subject('Cypress','tree',tree,x,-8.4,0,1.1))
    set.push(subject('Warehouse','building',x%2?clay:blue,x,-14.7,0,.4+Math.abs(x%5)*.14))
  }
  const courier=(x,z,turn=90)=>subject('Courier','person',gold,x,z,turn)
  const car=(x,z,turn=90)=>subject('Express','vehicle','#e7472e',x,z,turn)
  const keys=(...values)=>values.map(([t,v,ease='inout'])=>({t,v,ease}))
  let time=0
  function shot(label,seconds,actors,camera,motion,animation={}) {
    const n=project.clips.length+1
    const name='0'+n+'   '+label
    const cam={orbit:0,rise:6,dist:7,lens:35,x:0,y:1,z:0,pan:0,tilt:0,roll:0,shake:0,...camera}
    const subjects=[...actors,...set].map((s,i)=>({...s,id:'s'+(i+1)}))
    const movement={subject:'s1',follow:true,aim:true,origin:0,span:seconds,anchor:[cam.x,cam.y,cam.z],...motion}
    project.clips.push({
      id:'c_junction'+n,trackId:'V1',mediaId:'',kind:'scene',name,start:time,in:0,duration:seconds,volume:1,
      scene:{name,camera:cam,subjects,ground:'#cf9b72',sky:'#f6ceac',grid:false,shade:.77,sunTurn:-48,sunRise:37,movement},
      keys:animation
    })
    time+=seconds
  }
  shot('Establishing crane',3,[courier(-4,4.8),car(-11,-1.8)],{orbit:-23,dist:14,rise:2,lens:27},
    {rig:'crane',sweep:30,lift:32,frameX:.38,frameY:.62})
  shot('Steadicam walk',3,[courier(-4,4.8),car(-11,-1.8)],{orbit:-52,rise:9,dist:4.7,lens:37},
    {rig:'steadicam',responseMs:210,frameX:.35},{'s1.x':keys([0,-4],[3,1.3])})
  shot('Side tracking',4,[car(-11,-1.8),courier(1.3,4.8)],{orbit:14,dist:10,rise:8,lens:42},
    {rig:'dolly',responseMs:150,lookAhead:.12,frameX:.4},
    {'s1.x':keys([0,-11,'in'],[1,-8,'linear'],[3,3,'out'],[4,6]),'s1.z':keys([0,-1.8],[1.5,-1.8],[3,1.6]),'s1.turn':keys([0,90],[1.35,90],[2.25,58],[3.1,90])})
  shot('Cinematic orbit',3,[car(6,1.6),courier(1.3,4.8)],{orbit:-54,rise:14,dist:7.8,lens:40},
    {rig:'orbit',sweep:118,lift:-10,frameY:.56})
  shot('Handheld pursuit',2.5,[courier(1.3,4.8),car(6,1.6)],{orbit:-66,rise:8,dist:4.5,lens:32},
    {rig:'handheld',drift:1.25,frequency:2.2,responseMs:140,frameX:.42},
    {'s1.x':keys([0,1.3],[2.5,9]),'s1.turn':keys([0,90],[2,90],[2.5,180])})
  shot('Drone reveal',3.5,[courier(9,4.8,180),car(6,1.6)],{orbit:22,rise:5,dist:22,lens:30},
    {rig:'drone',travel:5,lift:30,sweep:-23,frameY:.68,horizon:true},
    {'s1.z':keys([0,4.8],[3.5,-4.8])})
  shot('Slow push-in',3,[courier(9,-4.8,20),car(6,1.6)],{orbit:16,dist:4,rise:11,lens:50},
    {rig:'dolly',travel:2.35,frameY:.62},{'cam.tilt':keys([0,0],[3,19]),'s1.turn':keys([0,20],[2,65])})
  shot('Stop and settle',4,[car(6,1.6),courier(9,-4.8,65)],{orbit:-16,rise:10,dist:9,lens:35},
    {rig:'steadicam',responseMs:420,weight:.8,smoothing:.18,drift:.1,frameX:.43},
    {'s1.x':keys([0,6],[2.55,17])})
  return project
}
