import React,{useState} from 'react';
import { Caption, FileButton, Paragraph } from './local-ui';
import {SAVE_KEY} from './storage';
export const transferKeys=['hebrew-progress.v1','hebrew-tests.v1','hebrew-day.v1','hebrew-meadow.v1'] as const;
const prefix='hebrew-hosted-demo-v1:';
const tag='hebrew-word-practice/progress-v1';
const blank=[{},{},{date:'',lessons:0,extras:0},[]];
const meadowIds=new Set(['majim','ets','perach','parpar','tsipor','kelev','dag','kochav']);
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const whole=(x:unknown):x is number=>Number.isSafeInteger(x)&&Number(x)>=0&&Number(x)<=1000000;
function parse(raw:string){
 if(raw.length>65536)throw Error('The code is too long.');
 const p=JSON.parse(raw);
 if(!record(p)||p.format!==tag||Object.keys(p).length!==5)throw Error('Invalid progress code.');
 const {progress,tests,day,meadow}=p;
 if(!record(progress)||Object.entries(progress).some(([k,v])=>!(/^(L|P|R|RA|W|M|S|SA|SR|SB|V):[a-zA-Z0-9\u0590-\u05ff _-]{1,100}$/u.test(k)&&record(v)&&Object.keys(v).length===2&&whole(v.seen)&&whole(v.right)&&v.right<=v.seen)))throw Error('Invalid practice history.');
 if(!record(tests)||Object.entries(tests).some(([k,v])=>!(/^[0-6]$/.test(k)&&record(v)&&Object.keys(v).length===2&&typeof v.passed==='boolean'&&whole(v.attempts))))throw Error('Invalid lesson history.');
 if(!record(day)||Object.keys(day).length!==3||typeof day.date!=='string'||!(day.date===''||/^\d{4}-\d{2}-\d{2}$/.test(day.date))||!whole(day.lessons)||!whole(day.extras))throw Error('Invalid daily progress.');
 if(!Array.isArray(meadow)||meadow.length>meadowIds.size||new Set(meadow).size!==meadow.length||meadow.some(k=>!meadowIds.has(k)))throw Error('Invalid meadow progress.');
 if(!(Object.keys(progress).length||Object.keys(tests).length||meadow.length||day.lessons||day.extras))throw Error('The code contains no saved progress.');
 return [progress,tests,day,meadow];
}
export function ImportProgress(){
 const [input,setInput]=useState(''),[status,setStatus]=useState(''),[staged,setStaged]=useState<ReturnType<typeof parse>|null>(null);
 const commit=()=>{if(!staged)return; const keys=transferKeys.map(k=>prefix+k);try{
 const prior=keys.map(k=>localStorage.getItem(k));
 if(prior.some((raw,i)=>raw!==null&&JSON.stringify(JSON.parse(raw))!==JSON.stringify(blank[i])))throw Error('This browser already has progress. Nothing was overwritten.');
 try{keys.forEach((k,i)=>localStorage.setItem(k,JSON.stringify(staged[i])));}
 catch{keys.forEach((k,i)=>prior[i]===null?localStorage.removeItem(k):localStorage.setItem(k,prior[i]!));throw Error('The browser prevented saving.');}
 // the single save document wins on load, so it has to go or the restore would be ignored
 try{localStorage.removeItem(SAVE_KEY);}catch{}
 window.location.reload();
 }catch(e){setStatus(e instanceof Error?e.message:'Could not restore progress.');}};
 const check=()=>{try{const data=parse(input);const passed=Object.values(data[1] as Record<string,{passed:boolean}>).filter(x=>x.passed).length;setStaged(data);setStatus(passed===1?'Found 1 completed lesson.':`Found ${passed} completed lessons.`);}catch{setStatus('Could not read this progress code.');}};
 return <details className="hlg-transfer"><summary>Restore progress</summary>
 <Paragraph>Paste a backup code or a progress code from the old game. Completed lessons stay complete. You still need the microphone for new speaking tasks.</Paragraph>
 <label htmlFor="hlg-transfer-input">Progress code</label>
 <textarea id="hlg-transfer-input" aria-label="Progress code" className="hlg-transfer-code" rows={3} value={input} spellCheck={false} onChange={e=>{setInput(e.target.value);setStaged(null);setStatus('');}}/>
 <div className="hlg-transfer-actions"><FileButton compact disabled={!input.trim()} onClick={check}>Check code</FileButton>
 {staged&&<FileButton compact variant="primary" onClick={commit}>Restore save</FileButton>}</div>
 <div role="status"><Caption>{status}</Caption></div>
 </details>;
}

export function ExportProgress(){
 const [code,setCode]=useState(''),[msg,setMsg]=useState('');
 const exportCode=()=>{try{
  const values=transferKeys.map((k,i)=>JSON.parse(localStorage.getItem(prefix+k)??JSON.stringify(blank[i])));
  const next=JSON.stringify({format:tag,progress:values[0],tests:values[1],day:values[2],meadow:values[3]});
  parse(next);setCode(next);setMsg('The code contains game progress only, no recordings.');
 }catch{setCode('');setMsg('No saved progress to back up. Nothing changed.');}};
 return <details className="hlg-transfer"><summary>Back up progress</summary>
 <Paragraph>Keep this code somewhere safe. You can use it to restore progress in a new browser. It cannot overwrite an existing save.</Paragraph>
 <FileButton compact onClick={exportCode}>Show backup code</FileButton>
 {code&&<><textarea aria-label="Backup code" className="hlg-transfer-code" rows={3} readOnly value={code}/><FileButton compact onClick={async()=>{try{await navigator.clipboard.writeText(code);setMsg('Code copied.');}catch{setMsg('Select the code and copy it manually.');}}}>Copy backup code</FileButton></>}
 <div role="status">{msg}</div></details>;
}
