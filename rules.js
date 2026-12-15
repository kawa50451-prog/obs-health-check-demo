'use strict';
// healthcheck/core.py classify_features と同じ規則。DOMを持たずNodeでも検証する。
(function(root){
const distributionCache=new WeakMap();
function absoluteValues(f){
 if(Array.isArray(f.absolute_values))return f.absolute_values;
 if(distributionCache.has(f))return distributionCache.get(f);
 const encoded=f.absolute_values;if(encoded?.encoding!=='delta-micro-v1')throw Error('振幅分布の形式が不正');
 const bytes=typeof atob==='function'?Uint8Array.from(atob(encoded.data),c=>c.charCodeAt(0)):Buffer.from(encoded.data,'base64');
 const values=[];let delta=0,multiplier=1,total=0;
 for(const byte of bytes){delta+=(byte&127)*multiplier;if(byte&128){multiplier*=128;}else{total+=delta;values.push(total/1000000);delta=0;multiplier=1;}}
 distributionCache.set(f,values);return values;
}
function classify(f,q){
 let status=0,reasons=[];const add=(s,n)=>{reasons.push(s);status=Math.max(status,n);};
 if(f.kind==='unavailable')return {status:2,reasons:[f.reason]};
 if(f.kind==='statistics'){add('統計値のみ・波形品質は未確認',1);if(f.rms>=q.event_rms)add('大振幅・常時微動から除外',1);return {status,reasons};}
 if(f.missing_fraction>0)add('欠損',f.missing_fraction>=q.missing_bad_fraction?2:1);
 if(f.time_count!==f.sample_count||f.sample_count!==f.expected_count)add('標本数不一致',2);
 if(f.time_invalid||f.time_deviation>q.time_tolerance_seconds)add('時刻の飛び',2);
 if(!f.finite_count)return {status:2,reasons:reasons.length?reasons:['欠損']};
 if(f.flat_longest>=q.flat_run_samples)add('張り付き',2);
 const count=absoluteValues(f).reduce((n,x)=>n+(Math.abs(x-q.sensor_limit)<=q.flat_tolerance?1:0),0);
 if(count/f.finite_count>=q.saturation_fraction)add('飽和',2);
 if(f.spike_deviation>Math.max(q.spike_minimum,q.spike_sigma*f.robust_sigma))add('スパイク',1);
 if(f.rms>=q.event_rms)add('大振幅・常時微動から除外',1);
 return {status,reasons};
}
const median=xs=>{if(!xs.length)return null;const a=xs.slice().sort((a,b)=>a-b),i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;};
function recalculate(data,q,overrides={}){
 const c=data.processing.config,roof=c.data.roof_channels;
 const rows=data.quality.map(r=>{
  const a=classify(r.features,q);
  if(a.status===0&&roof.includes(r.channel)&&r.spectrum_reason){a.status=1;a.reasons.push(r.spectrum_reason);}
  return {...r,...a,frequency_hz:a.status===0?r.candidate_frequency_hz:null,automatic_status:a.status,overridden:false};
 });
 // 自動の屋上不一致を先に記録し、その後に人の判定を適用する。
 for(let h=0;h<data.summary.hours;h++){
  const rr=rows.filter(r=>r.hour===h&&roof.includes(r.channel)&&r.status===0&&r.frequency_hz!=null);
  if(rr.length>1&&Math.max(...rr.map(r=>r.frequency_hz))-Math.min(...rr.map(r=>r.frequency_hz))>c.spectrum.roof_disagreement_hz){
   rr.forEach(r=>{r.status=1;r.automatic_status=1;r.frequency_hz=null;r.reasons.push('屋上XYの山が不一致');});
  }
 }
 rows.forEach(r=>{const o=overrides[`${r.hour}|${r.channel}`];if(o){r.status=o.status;r.overridden=true;r.memo=o.memo;r.frequency_hz=o.status===0?r.candidate_frequency_hz:null;}});
 const hourly=Array.from({length:data.summary.hours},(_,hour)=>{
  const rr=rows.filter(r=>r.hour===hour&&roof.includes(r.channel)&&r.status===0&&r.frequency_hz!=null),fs=rr.map(r=>r.frequency_hz);
  const mismatch=fs.length>1&&Math.max(...fs)-Math.min(...fs)>c.spectrum.roof_disagreement_hz;
  return {hour,frequency_hz:mismatch?null:median(fs),note:mismatch?'屋上XYの山が不一致':fs.length===1?'屋上1chのみ':fs.length?'':'使用可能な屋上波形なし'};
 });
 return {rows,hourly,f0:median(hourly.filter(r=>r.hour<c.spectrum.baseline_hours&&r.frequency_hz!=null).map(r=>r.frequency_hz))};
}
const api={classify,recalculate,median,absoluteValues};root.HealthRules=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
