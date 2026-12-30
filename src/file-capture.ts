// Microphone capture for the speaking check. It was defined inline on the old
// page; the worker only ever sees finished audio, this hands it over.
function fileCapture(context: AudioContext){
 const input=context.createScriptProcessor(2048,1,1);
 let listening=false, count=0, parts=[], speaking=false, quietChunks=0, chunks=0;
 const port={onmessage:null,postMessage(command){
  if(command==='start'){parts=[];count=0;listening=true;speaking=false;quietChunks=0;chunks=0;}
  if(command==='stop')complete();
  if(command==='cancel'){listening=false;for(const p of parts)p.fill(0);parts=[];count=0;}
 }};
 function complete(){
  if(!listening)return;listening=false;
  const buffer=new Float32Array(count);let pos=0;
  for(const part of parts){buffer.set(part,pos);pos+=part.length;part.fill(0);}
  count=0;parts=[];
  port.onmessage?.({data:buffer.buffer});
 }
 input.onaudioprocess=event=>{
  if(!listening)return;
  const inputData=event.inputBuffer.getChannelData(0);
  parts.push(new Float32Array(inputData));count+=inputData.length;chunks++;
  let s=0;for(let i=0;i<inputData.length;i++)s+=inputData[i]*inputData[i];
  const rms=Math.sqrt(s/inputData.length);
  if(rms>0.012){speaking=true;quietChunks=0;}else if(speaking)quietChunks++;
  const sec=context.sampleRate;
  if(speaking&&quietChunks>=Math.ceil(sec*0.9/2048))complete();
  else if(!speaking&&chunks>=Math.ceil(sec*4/2048))complete();
  else if(count>=sec*6)complete();
 };
 Object.defineProperty(input,'port',{value:port});
 return input;
}

// Installs it on window, which is where the speech lesson looks for it.
export function installFileCapture() {
    const w = window as unknown as { fileCapture?: typeof fileCapture };
    if (!w.fileCapture) w.fileCapture = fileCapture;
}
