'use strict';
(function(root){
 const base={structure:'RC',structureName:'',floors:3,storyHeight:3.5,height:10.5,formula:'code',alpha:0,c0:.02,c1:.01,a:.02,b:1,E:25000000000,I:.0016,columns:12,weight:8000,area:300,g:9.80665};
 const presets={'RC 3階の校舎':{...base},'S 造 2階の体育館':{...base,structure:'S',floors:2,storyHeight:6,height:12,alpha:1,a:.03,E:200000000000,I:.0001,columns:8,weight:5000,area:600},'木造 2階の住宅':{...base,structure:'wood',floors:2,storyHeight:3,height:6,formula:'floors',a:.06,alpha:1,E:10000000000,I:.00001728,columns:16,weight:2000,area:70}};
 function validate(o){
  if(!o||typeof o!=='object'||!['RC','S','SRC','wood','wall','other'].includes(o.structure)||!['code','height','floors','sdof','free'].includes(o.formula))throw Error('構造種別または算定式が不正');
  const v={...base,...o};
  for(const k of ['floors','storyHeight','height','a','E','I','columns','weight','area','g'])if(!Number.isFinite(v[k])||v[k]<=0)throw Error('建物の諸元と係数には正数が必要');
  for(const k of ['c0','c1','alpha','b'])if(!Number.isFinite(v[k]))throw Error('係数には数値が必要');
  if(v.alpha<0||v.alpha>1||v.c0<0||v.c1<0||!Number.isInteger(v.floors)||!Number.isInteger(v.columns))throw Error('α は0〜1、階数と柱本数は整数が必要');
  v.structureName=String(v.structureName||'').slice(0,80);return v;
 }
 function calculate(o){
  const v=validate(o);let T,k=null,m=null;
  if(v.formula==='code')T=v.height*(v.c0+v.c1*v.alpha);
  if(v.formula==='height')T=v.a*v.height;
  if(v.formula==='floors')T=v.a*v.floors;
  if(v.formula==='free')T=v.a*v.height**v.b;
  if(v.formula==='sdof'){k=v.columns*12*v.E*v.I/v.storyHeight**3;m=v.weight*v.area*v.floors/v.g;T=2*Math.PI*Math.sqrt(m/k);}
  if(!Number.isFinite(T)||T<=0||!Number.isFinite(1/T))throw Error('周期を算定できない');
  return {T,f:1/T,k,m};
 }
 const api={base,presets,validate,calculate};root.BuildingCalculation=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
