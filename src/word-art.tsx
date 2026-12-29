import React from 'react';
import {Pictogram} from './pictograms';
import {clueArt} from './clue-asset';
export function WordArt({clip,emoji,label}:{clip?:string;emoji:string;label?:string}){
 const src=clip ? clueArt[clip] : undefined;
 return src?<img className="word-art" data-art={clip} src={src} alt={label||''} draggable={false}/>:<Pictogram value={emoji} label={label}/>;
}
