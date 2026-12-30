import React, {useEffect,useRef,useState} from 'react';
import {FileButton} from './local-ui';
import {WORKER_SOURCE} from './speech-worker-source';
import {installFileCapture} from './file-capture';

// The old page carried both of these as inline scripts; the rebuild brings its own.
if (!window.HebrewWorkerSource) window.HebrewWorkerSource = WORKER_SOURCE;
installFileCapture();

declare global{interface Window{HebrewWorkerSource:string;fileCapture:(context:AudioContext)=>ScriptProcessorNode&{port:{postMessage:(message:string)=>void;onmessage:((event:MessageEvent<ArrayBuffer>)=>void)|null}}}}

type Capture=ReturnType<Window['fileCapture']>;
let worker:Worker|null=null;
let preparing:Promise<void>|null=null;
let modelReady=false;
let stream:MediaStream|null=null;
let ctx:AudioContext|null=null;
let capture:Capture|null=null;
let openToken=0;
let requestId=0;
const pending=new Map<number,{resolve:(text:string)=>void,reject:()=>void}>();
function clearWorker(){worker?.terminate();worker=null;preparing=null;modelReady=false;for(const p of pending.values())p.reject();pending.clear();}

export function stopLessonMic(){
 openToken++;
 capture?.port.postMessage('cancel'); if(capture){capture.port.onmessage=null;capture.disconnect();capture=null;}
 stream?.getTracks().forEach(t=>t.stop());stream=null;
 if(ctx)void ctx.close().catch(()=>{});ctx=null;
}
window.addEventListener('pagehide',()=>{stopLessonMic();clearWorker();});

function prepare(status:(s:string)=>void){
 if(preparing)return preparing;
 preparing=new Promise<void>((resolve,reject)=>{
  if(worker)worker.terminate();
  const url=URL.createObjectURL(new Blob([window.HebrewWorkerSource],{type:'text/javascript'}));
  try{worker=new Worker(url);}finally{URL.revokeObjectURL(url);}
  let ready=false;
  const timer=window.setTimeout(()=>{if(!ready){reject();clearWorker();}},180000);
  worker.onmessage=({data})=>{
    if(data.type==='part'&&!ready)status(`Sprachdateien geladen: ${data.done} von 4.`);
    if(data.type==='ready'&&!ready){ready=true;modelReady=true;clearTimeout(timer);resolve();}
    if(data.type==='result'){const p=pending.get(data.id);pending.delete(data.id);p?.resolve(data.text);}
    if(data.type==='failure'){if(!ready){clearTimeout(timer);reject();clearWorker();}else{const p=pending.get(data.id);pending.delete(data.id);p?.reject();}}
  };
  worker.onerror=()=>{clearTimeout(timer);reject();clearWorker();};
  worker.postMessage({type:'start'});
 });
 return preparing;
}

async function startMicrophone(processed=true){
 if(!navigator.mediaDevices?.getUserMedia||!window.AudioContext)throw new DOMException('unavailable','NotFoundError');
 if (stream?.getAudioTracks().some(t=>t.readyState==='live')&&ctx&&capture){await ctx.resume();return {context:ctx,stream,capture};}
 const token=++openToken;
 const ac=new AudioContext();ctx=ac;await ac.resume();
 if(token!==openToken)return null;
 try{
  const s=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:processed,noiseSuppression:processed,autoGainControl:processed}});
  if(token!==openToken){s.getTracks().forEach(t=>t.stop());return null;}
  stream=s;const node=window.fileCapture(ac);capture=node;const muted=ac.createGain();muted.gain.value=0;node.connect(muted);muted.connect(ac.destination);ac.createMediaStreamSource(s).connect(node);
  return {context:ac,stream:s,capture:node};
 } catch(error){if(token===openToken)stopLessonMic();throw error;}
}
function doDecode(buffer:ArrayBuffer,rate:number){
 return new Promise<string>((resolve,reject)=>{
  const w=worker;if(!w){reject();return;}
  const id=++requestId;
  const timer=window.setTimeout(()=>{pending.delete(id);reject();clearWorker();},18000);
  pending.set(id,{resolve:text=>{clearTimeout(timer);resolve(text);},reject:()=>{clearTimeout(timer);reject();}});
  w.postMessage({type:'decode',id,rate,buffer},[buffer]);
 });
}
// Acceptance is by SOUND, not spelling. Each word lists its acceptable spoken forms:
// spelling variants sharing the word's pronunciation pass (צפור = ציפור);
// anything acoustically different fails (דג ≠ דק, כלב ≠ כוכב). Yod/vav are only folded
// where they are true matres lectionis in THIS word - never mechanically (מים ≠ מם, לילה ≠ ללה).
const SPOKEN_FORMS:Record<string,string[]>={'אימא':['אמא'],'צפור':['ציפור'],'כוכב':['ככב'],'טוב':['טב'],'דוב':['דב']};
const simpleHe=(s:string)=>s.normalize('NFD').replace(/[^\u05d0-\u05eaA-Za-z0-9\s]/g,'').trim().replace(/\s+/g,' ');
const formsOf=(w:string)=>[w,...(SPOKEN_FORMS[w]||[])];
export function wordMatch(expected:string,decoded:string,others:string[]=[]){
 const actual=simpleHe(decoded);const want=simpleHe(expected);
 if(!actual)return {actual,ok:false};
 const wt=want.split(' '),at=actual.split(' ');
 // The table reads both ways: a word listed as an accepted spoken form of another
 // is equivalent whichever side of the comparison it shows up on.
 const hit=(a:string,w:string)=>formsOf(w).includes(a)||formsOf(a).includes(w);
 if(wt.length===1&&at.every(a=>hit(a,want)))return {actual,ok:true}; // the word, its spoken variant, or said repeatedly
 const own=new Set(wt.flatMap(w=>formsOf(w)));
 if(others.some(o=>{const t=simpleHe(o);return t&&!own.has(t)&&at.includes(t);}))return {actual,ok:false}; // a different lesson word was said
 if(wt.length>1&&wt.every(w=>at.some(a=>hit(a,w))))return {actual,ok:true}; // phrase: every word heard
 return {actual,ok:false};
}
export function SpeakGate({he,listen,onPass,locked,beforeRecord,debug,others,onSkip}: {he:string;listen:()=>void;onPass:()=>void;locked:boolean;beforeRecord:()=>void;debug?:boolean;others?:string[];onSkip?:()=>void}){
 const [attempted,setAttempted]=useState(false);
 const [stage,setStage]=useState<'idle'|'loading'|'ready'|'mic'|'record'|'check'|'retry'|'pass'>('idle');
 const [message,setMessage]=useState('Die Stimme bleibt auf diesem Computer.');
 const [heard,setHeard]=useState('');
 const [stats,setStats]=useState('');
 const [clipUrl,setClipUrl]=useState('');
 const active=useRef(true);
 const timer=useRef<number|undefined>(undefined);
 const stop=useRef<(()=>void)|null>(null);
 useEffect(()=>{active.current=true;return()=>{active.current=false;clearTimeout(timer.current);stop.current?.();};},[]);
 const setup=()=>{
  setAttempted(true);setStage('loading');setMessage('Sprachdateien werden vorbereitet (beim ersten Mal 72 MB).');
  void prepare(s=>{if(active.current)setMessage(s);}).then(()=>{if(active.current){setStage('ready');setMessage('Jetzt kannst du das Wort sprechen.');}}).catch(()=>{if(!active.current)return;setStage('idle');setMessage('Die Sprachdateien sind nicht bereit. Prüfe die Verbindung und versuche es noch einmal.');});
 };
 const record=async()=>{
  if(locked)return;
  beforeRecord();
  setAttempted(true);setStats('');setClipUrl('');
  setStage('mic');setHeard('');setMessage('Erlaube das Mikrofon, wenn der Browser fragt.');
  try{
   const ready=await startMicrophone();if(!ready||!active.current){if(ready)stopLessonMic();return;}
   const {context,stream,capture}=ready;
   const tracks=stream.getAudioTracks();tracks.forEach(t=>t.enabled=true);
   const cleanup=()=>{capture.port.onmessage=null;capture.port.postMessage('cancel');tracks.forEach(t=>t.enabled=false);};
   stop.current=cleanup;
   capture.port.onmessage=async({data})=>{
    clearTimeout(timer.current);cleanup();stop.current=null;
    if(!active.current)return;
    const samples=new Float32Array(data);let peak=0,sum=0;for(const sample of samples){peak=Math.max(peak,Math.abs(sample));sum+=sample*sample;}
    if(debug){
     const dur=samples.length/context.sampleRate,db=peak>0?(20*Math.log10(peak)).toFixed(0):'-∞';
     setStats(`Aufnahme: ${dur.toFixed(1)}s · ${(context.sampleRate/1000).toFixed(1)} kHz · Spitze ${db} dB`);
     try{
      const n=samples.length,buf=new ArrayBuffer(44+n*2),v=new DataView(buf),ws=(o:number,s:string)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
      ws(0,'RIFF');v.setUint32(4,36+n*2,true);ws(8,'WAVE');ws(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,context.sampleRate,true);v.setUint32(28,context.sampleRate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);ws(36,'data');v.setUint32(40,n*2,true);
      for(let i=0;i<n;i++)v.setInt16(44+i*2,Math.max(-32768,Math.min(32767,Math.round(samples[i]*32767))),true);
      // data: URI, not blob: - the page CSP allows media-src data: only
      const bytes=new Uint8Array(buf);let bin='';
      for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
      setClipUrl('data:audio/wav;base64,'+btoa(bin));
     }catch{/* replay optional */}
    }
    if(samples.length<context.sampleRate*.15||peak<.007||Math.sqrt(sum/Math.max(1,samples.length))<.0014){const msg=samples.length===0?'Das Mikrofon liefert keine Ton-Daten.':peak===0?'Die Aufnahme ist stumm. Prüfe, ob das Mikrofon stummgeschaltet ist.':'Das Signal war zu leise. Sprich näher am Mikrofon und versuch es noch einmal.';samples.fill(0);setStage('retry');setMessage(msg);return;}
    setStage('check');setMessage('Ich höre nach …');
    try{
     const answer=wordMatch(he,await doDecode(data,context.sampleRate),others);if(!active.current)return;
     setHeard(answer.actual);setStage(answer.ok?'pass':'retry');
     // A near miss (something was heard, just not the word) replays the word at once,
     // so she hears it again before the next attempt instead of facing a bare fail.
     if(!answer.ok&&answer.actual){try{listen();}catch{/* replay is a courtesy */}}
     setMessage(answer.ok?'Erkannt! Du kannst weiter.':answer.actual?(simpleHe(he)==='גן'&&/^(דן|גם)( (דן|גם))*$/.test(answer.actual)?'Ich habe ein anderes Wort verstanden. Hör dir גַּן noch einmal an und sag es nach dem roten Punkt.':'Ich habe ein anderes Wort verstanden. Hör noch einmal hin und versuch es erneut.'):'Ich habe das Wort nicht verstanden. Versuch es noch einmal.');
    }catch{if(active.current){setStage('idle');setMessage('Die Spracherkennung ist nicht bereit. Bereite sie noch einmal vor.');}}
   };
   capture.port.postMessage('start');setStage('record');setMessage('● Jetzt sprechen.');
   timer.current=window.setTimeout(()=>{if(!active.current)return;cleanup();stop.current=null;setStage('retry');setMessage('Ich konnte nichts aufnehmen. Prüfe dein Mikrofon und versuche es noch einmal.');},9000);
  }catch(err){if(active.current){setStage('retry');setMessage(err instanceof DOMException&&['NotAllowedError','SecurityError'].includes(err.name)?'Das Mikrofon ist nicht erlaubt. Erlaube es im Browser und versuche es noch einmal.':'Kein Mikrofon gefunden. Schließe eines an oder pausiere die Lektion.');}}
 };
 const busy=['loading','mic','record','check'].includes(stage);
 return <section className="hlg-speak" aria-label="Wort sprechen">
  <p><strong>2. Sag das Wort: <b lang="he" dir="rtl">{he}</b></strong></p>
  <div className="hlg-center">
   <FileButton compact onClick={listen} disabled={busy}>🔊 Wort hören</FileButton>
   {stage==='pass'?<FileButton variant="primary" onClick={onPass}>Weiter</FileButton>:stage==='record'?<FileButton variant="primary" onClick={()=>capture?.port.postMessage('stop')}>Jetzt prüfen</FileButton>:<FileButton variant="primary" disabled={busy||locked} onClick={()=>{if(!modelReady){setup();return;}void record();}}>{stage==='idle'&&!modelReady?'Sprechen vorbereiten':stage==='loading'?'Lädt …':stage==='mic'?'Mikrofon …':stage==='check'?'Ich höre nach …':stage==='retry'?'Noch einmal sprechen':'Wort sprechen'}</FileButton>}
  </div>
  <p role="status" className="hlg-speak-msg" data-tone={stage==='record'?'live':stage}>{message}</p>
  {heard&&<p className="local-caption">Verstanden: <b lang="he" dir="rtl">{heard.slice(0,60)}</b></p>}
  {debug&&stats&&<p className="local-caption">{stats}</p>}
  {debug&&clipUrl&&<p className="local-caption">So hat das Mikrofon es gehört: <audio controls src={clipUrl} style={{verticalAlign:'middle',maxWidth:'100%'}}/></p>}
  {onSkip&&attempted&&stage!=='pass'&&<div className="hlg-center"><FileButton compact variant="ghost" onClick={()=>{stopLessonMic();onSkip();}}>Jetzt überspringen</FileButton></div>}
 </section>;
}

export function CaptureCheck(){
 const [state,setState]=useState('Not recorded yet.'),[clip,setClip]=useState(''),[busy,setBusy]=useState(false);
 const active=useRef(true),stop=useRef<(()=>void)|null>(null),timer=useRef<number|undefined>(undefined);
 useEffect(()=>{active.current=true;return()=>{active.current=false;clearTimeout(timer.current);stopLessonMic();};},[]);
 const begin=async()=>{
  stopLessonMic();setClip('');setBusy(true);setState('Waiting for microphone permission or input.');
  const fail=(text:string)=>{if(!active.current)return;clearTimeout(timer.current);stop.current=null;stopLessonMic();setBusy(false);setState(text);};
  timer.current=window.setTimeout(()=>fail('No microphone input became available. Check the browser permission and selected microphone.'),10000);
  try{
   const ready=await startMicrophone(false);if(!ready||!active.current)return;
   clearTimeout(timer.current);const {context,capture,stream}=ready;
   const track=stream.getAudioTracks()[0];const label=track?.label||'Default microphone';
   capture.port.onmessage=({data})=>{
    if(!active.current)return;const samples=new Float32Array(data);let peak=0;for(const x of samples)peak=Math.max(peak,Math.abs(x));
    const n=samples.length,secs=n/context.sampleRate;
    if(!n){fail('The microphone opened but sent no audio frames. Try another browser or input.');return;}
    if(peak>0){
     const buf=new ArrayBuffer(44+n*2),v=new DataView(buf),ws=(o:number,s:string)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
     ws(0,'RIFF');v.setUint32(4,36+n*2,true);ws(8,'WAVE');ws(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,context.sampleRate,true);v.setUint32(28,context.sampleRate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);ws(36,'data');v.setUint32(40,n*2,true);
     for(let i=0;i<n;i++)v.setInt16(44+i*2,Math.max(-32768,Math.min(32767,Math.round(samples[i]*32767))),true);
     const bytes=new Uint8Array(buf);let bin='';for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode(...bytes.subarray(i,i+0x8000));setClip('data:audio/wav;base64,'+btoa(bin));
    }
    samples.fill(0);fail(peak===0?`The microphone delivered ${secs.toFixed(1)} seconds of silence (${label}). Check the input or mute switch.`:`Captured ${secs.toFixed(1)} seconds (${label}, peak ${Math.round(20*Math.log10(peak))} dB). Play it back to check what reached the game.`);
   };
   stop.current=()=>capture.port.postMessage('stop');setState('Recording now. Say anything, then stop or wait a few seconds.');capture.port.postMessage('start');
   timer.current=window.setTimeout(()=>{stop.current?.();if(stop.current)fail('The microphone opened but sent no audio frames.');},7000);
  }catch(err){const name=(err as {name?:string})?.name;fail(name==='NotAllowedError'||name==='SecurityError'?'Microphone permission denied. Open the game directly in a browser and allow the microphone.':name==='NotFoundError'?'No microphone input is available. Check your browser and device.':'Could not open the microphone. Check your browser, input and permission.');}
 };
 return <section className="hlg-speak" aria-label="Microphone capture check"><p><strong>Check recording only</strong></p><p>Say anything. This tests the microphone without speech recognition or a model download. The recording stays on this device.</p><div className="hlg-center"><FileButton compact onClick={begin} disabled={busy}>Record a quick sample</FileButton>{busy&&<FileButton compact onClick={()=>stop.current?.()} disabled={!stop.current}>Stop recording</FileButton>}</div><p role="status">{state}</p>{clip&&<audio aria-label="Recorded sample" controls src={clip} style={{maxWidth:'100%'}}/>}</section>;
}
