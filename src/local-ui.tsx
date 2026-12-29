import React, {useEffect,useState} from 'react';
export function FileCard({children}:React.PropsWithChildren){return <main className="local-card" lang="de">{children}</main>}
export function Header({title,fact}:{title:string;fact?:string}){return <header className="local-header">{fact&&<p>{fact}</p>}<h1>{title}</h1></header>}
export function Group({label,heading,children}:React.PropsWithChildren<{label:string;heading?:boolean|string}>){return <section className="local-group">{heading?<h2>{typeof heading==='string'?heading:label}</h2>:<p className="local-caption">{label}</p>}{children}</section>}
export function Paragraph({children}:React.PropsWithChildren){return <p className="local-paragraph">{children}</p>}
export function Caption({children}:React.PropsWithChildren){return <p className="local-caption">{children}</p>}
export function Closing({children}:React.PropsWithChildren){return <footer className="local-caption">{children}</footer>}
export function FileButton({variant='secondary',compact,selected,children,...props}:React.PropsWithChildren<React.ButtonHTMLAttributes<HTMLButtonElement>&{variant?:'primary'|'secondary'|'ghost';compact?:boolean;selected?:boolean}>){return <button {...props} type="button" className={`local-btn local-${variant}${compact?' local-compact':''}`} aria-pressed={selected}>{children}</button>}
export function useLocalState<T>(name:string,initial:T){
 const key=(import.meta.env.PREVIEW?'hebrew-rose-preview-v1:':'hebrew-hosted-demo-v1:')+name;
 const [available,setAvailable]=useState(true);
 const [value,setValue]=useState<T>(()=>{try{const raw=localStorage.getItem(key);return raw===null?initial:JSON.parse(raw);}catch{return initial;}});
 useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{setAvailable(false);}},[key,value]);
 return [value,setValue,{ready:true,message:available?'Diese Test-Version speichert nur auf diesem Gerät.':'Der Browser speichert den Fortschritt hier nicht dauerhaft.'}] as const;
}
