import React from 'react';
const paths: Record<string, React.ReactNode> = {
 compass:<><circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z"/></>,
 lock:<><rect x="5.5" y="10" width="13" height="10" rx="2"/><path d="M8.5 10V7a3.5 3.5 0 0 1 7 0v3M12 14v2"/></>,
 garden:<><path d="M12 21v-9m0 2C7 14 4 11 4 6c5 0 8 2 8 7m0 1c0-5 2-8 8-9 0 6-3 9-8 9zM8 21h8"/></>,
 meadow:<><path d="M12 20v-9m0 0C8 3 2 5 4 11c.5 2 3.5 3.5 5 2-4 3-2 7 3 5m0-7c4-8 10-6 8 0-.5 2-3.5 3.5-5 2 4 3 2 7-3 5"/></>,
 memo:<><rect x="3.5" y="3.5" width="10" height="14" rx="2" transform="rotate(-12 8 11)"/><rect x="10" y="5.5" width="10" height="14" rx="2" transform="rotate(12 15 12.5)"/><path d="m15 9 2 3-2 3-2-3z"/></>,
 letters:<><path d="m7 19 5-14 5 14M9 14h6"/></>,
 words:<><path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1v14"/></>,
 greetings:<><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 6 8 7 8-7"/></>,
 syllables:<><path d="M3 14h3l2-6 3 11 3-14 3 9h4"/></>,
 pairs:<><circle cx="9" cy="11" r="5"/><circle cx="15" cy="13" r="5"/></>,
 sound:<><path d="M3 9v6h4l5 4V5L7 9H3Zm12-1a6 6 0 0 1 0 8m2.5-10.5a9 9 0 0 1 0 13"/></>,
 back:<><path d="M4 12h16m-16 0 6-6m-6 6 6 6"/></>,
 gem:<><path d="M12 2 20 8v8l-8 6-8-6V8l8-6Zm0 4 4 6-4 6-4-6 4-6Z"/></>,
 done:<><path d="m5 12 4 4 10-10"/></>,
 speech:<><path d="M4 5h16v11H9l-5 4V5Zm4 5h8m-8 3h5"/></>,
};
export function AdventureIcon({name}:{name:string}){return <svg className="adv-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]||paths.compass}</svg>}
