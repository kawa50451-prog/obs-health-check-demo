'use strict';
(() => {
const D=window.OBS_DATA,$=id=>document.getElementById(id),R=window.HealthRules,B=window.BuildingCalculation;
if(!D){$('numbers').textContent='集計データなし。run.py を実行する。';return;}
const S=D.summary,C=D.processing.config,isTest=new URLSearchParams(location.search).has('selftest');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,n=3)=>v==null||!Number.isFinite(v)?'未算出':v.toFixed(n),pct=v=>fmt(v*100,1)+'%';
const labels=['使える','要確認','使えない'],colors=['#4c8066','#d8b655','#b65b50'];
const keyPrefix='obs-v2:',datasetKey=D.processing.input_sha256;
const notify=s=>{$('message').textContent=s;};
function read(key,fallback){try{const raw=isTest?null:localStorage.getItem(keyPrefix+key);return raw?JSON.parse(raw):fallback;}catch(e){notify('保存内容を読めないため既定値で表示');return fallback;}}
function save(key,value){if(isTest)return;try{localStorage.setItem(keyPrefix+key,JSON.stringify(value));}catch(e){notify('ブラウザに保存できません。書き出しで設定を保存してください。');}}
const defaultQ={...C.quality};
function validQ(q){return q&&Object.keys(defaultQ).every(k=>Number.isFinite(q[k])&&q[k]>0)&&q.missing_bad_fraction<=1&&q.saturation_fraction<=1&&Number.isInteger(q.flat_run_samples);}
let q=read('thresholds',defaultQ);if(!validQ(q))q={...defaultQ};
let calc=read('calculation',B.base);try{calc=B.validate(calc);}catch(e){calc={...B.base};}
let calcPresets={...B.presets},thresholdPresets={};
for(const [name,value] of Object.entries(read('calculation-presets',{})||{})){try{calcPresets[name]=B.validate(value);}catch(e){/* 壊れた保存組は読み込まない */}}
for(const [name,value] of Object.entries(read('threshold-presets',{})||{}))if(validQ(value))thresholdPresets[name]=value;
let overrides=read('overrides:'+datasetKey,{});if(!overrides||typeof overrides!=='object'||Array.isArray(overrides))overrides={};
for(const [k,v] of Object.entries(overrides))if(!v||![0,1,2].includes(v.status)||typeof v.memo!=='string')delete overrides[k];
const defaultIntervals=S.model?[{name:'積雪',start:S.model.snow_start_hour,end:S.model.snow_end_hour-1},{name:'地震',start:S.model.earthquake_hour,end:S.model.earthquake_hour}]:[];
let intervals=read('intervals:'+datasetKey,defaultIntervals);
if(!Array.isArray(intervals)||intervals.some(v=>!v||typeof v.name!=='string'||!Number.isInteger(v.start)||!Number.isInteger(v.end)||v.start<0||v.end<v.start||v.end>=S.hours))intervals=structuredClone(defaultIntervals);
let begin=0,end=S.hours-1,selected=null,result,calculated,editing=false;
const dateObj=h=>new Date(new Date(S.start).getTime()+(h+9)*3600000);
const date=h=>{const d=dateObj(h);return `${d.getUTCMonth()+1}/${String(d.getUTCDate()).padStart(2,'0')}`;};
const stamp=h=>`${date(h)} ${String(dateObj(h).getUTCHours()).padStart(2,'0')}:00`;
const localTime=h=>dateObj(h).toISOString().slice(0,16);
const fromLocal=s=>(new Date(s+'+09:00').getTime()-new Date(S.start).getTime())/3600000;
const inside=r=>r.hour>=begin&&r.hour<=end;
const key=r=>`${r.hour}|${r.channel}`;
const rowFor=()=>selected&&result.rows.find(r=>r.hour===selected.hour&&r.channel===selected.channel);
const bindActivation=(el,fn)=>{el.addEventListener('click',fn);el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();fn();}});};
function refresh(){result=R.recalculate(D,q,overrides);render();}
function render(){renderRange();renderNumbers();quality();frequency();renderReviews();selectionText();}
function renderNumbers(){
 const rows=result.rows.filter(inside),hours=result.hourly.filter(inside),count=end-begin+1;
 const metric=(label,value)=>`<div class="metric"><div class="metric-label">${label}</div><div class="metric-value">${value}</div></div>`;
 $('numbers').innerHTML=metric('対象期間',count%24===0?`${count/24}<small>日間</small>`:`${count}<small>時間</small>`)+metric('予定した時間',`${hours.length}<small>時間</small>`)+metric('使える割合',pct(rows.filter(r=>r.status===0).length/rows.length))+metric('確認する時間',`${new Set(rows.filter(r=>r.status>0).map(r=>r.hour)).size}<small>時間</small>`);
}
function renderRange(){
 $('range-start').value=begin;$('range-end').value=end;$('start-label').textContent=stamp(begin);$('end-label').textContent=stamp(end);
 const max=Math.max(1,S.hours-1);$('range-fill').style.left=100*begin/max+'%';$('range-fill').style.right=100*(1-end/max)+'%';
 $('range-start').style.zIndex=begin===end&&begin===0?'3':'1';$('range-end').style.zIndex='2';
 $('day').value=begin===0&&end===S.hours-1?'all':begin%24===0&&end===Math.min(begin+23,S.hours-1)?String(Math.floor(begin/24)):'custom';
 $('range-start').setAttribute('aria-valuetext',stamp(begin));$('range-end').setAttribute('aria-valuetext',stamp(end));
}
function setRange(a,b){begin=Math.max(0,Math.min(S.hours-1,Math.round(a)));end=Math.max(begin,Math.min(S.hours-1,Math.round(b)));if(selected&&(selected.hour<begin||selected.hour>end))selected=null;render();}
function quality(){
 const width=$('quality').clientWidth,left=46,w=width-left-5,count=end-begin+1;
 let out=`<svg viewBox="0 0 ${width} 100" role="group" aria-label="時間とチャンネルごとの品質">`;
 S.channels.forEach((ch,j)=>{
  out+=`<text x="0" y="${26+j*20}">${esc(ch)}</text>`;
  result.rows.filter(r=>r.channel===ch&&inside(r)).forEach(r=>{
   const active=selected&&selected.hour===r.hour&&(selected.channel===ch||selected.allChannels);
   const label=`${stamp(r.hour)} ${ch} ${labels[r.status]}：${r.reasons.join('、')||'点検を通過'}${r.overridden?' / 人が上書き':''}`;
   out+=`<rect class="quality-cell${active?' selected':''}" tabindex="0" role="button" aria-pressed="${Boolean(active)}" aria-label="${esc(label)}" data-hour="${r.hour}" data-channel="${esc(ch)}" x="${left+(r.hour-begin)*w/count}" y="${13+j*20}" width="${Math.max(.5,w/count-.4)}" height="16" fill="${colors[r.status]}"><title>${esc(label)}</title></rect>`;
   if(r.overridden)out+=`<path d="M${left+(r.hour-begin)*w/count},${13+j*20}h${Math.max(.5,w/count-.4)}" stroke="#152b3b" stroke-width="3" pointer-events="none"/>`;
  });
 });
 const step=count<=12?2:count<=24?6:width<600?48:24;
 for(let h=begin;h<=end;h+=step)out+=`<text x="${Math.min(width-34,left+(h-begin)*w/count)}" y="94">${count<=24?stamp(h).split(' ')[1]:date(h)}</text>`;
 $('quality').innerHTML=out+'</svg>';
 $('quality').querySelectorAll('.quality-cell').forEach(el=>bindActivation(el,()=>selectRecord(Number(el.dataset.hour),el.dataset.channel)));
}
function selectRecord(hour,channel,allChannels=false){
 selected={hour,channel:channel||C.data.roof_channels[0],allChannels};
 if(hour<begin||hour>end){begin=Math.floor(hour/24)*24;end=Math.min(begin+23,S.hours-1);}
 render();const r=rowFor();if(r){$('override-status').value=r.status;$('override-memo').value=r.memo||'';}
}
function selectionText(){
 const r=rowFor();if(!r){$('selection').textContent='';$('frequency-selection').textContent='';$('override-target').textContent='短冊または一覧から記録を選択';return;}
 const hour=result.hourly[r.hour];
 $('selection').textContent=`${stamp(r.hour)} JST ｜ ${r.channel} ｜ ${labels[r.status]}${r.overridden?'＊':''} ｜ ${r.reasons.join('、')||'品質点検を通過'}${r.memo?' ｜ '+r.memo:''}`;
 $('frequency-selection').textContent=`${stamp(r.hour)} ｜ 屋上 ${fmt(hour.frequency_hz)} Hz ｜ ${r.channel} ${fmt(r.frequency_hz)} Hz ｜ ${labels[r.status]}${r.overridden?'＊':''} ｜ ${r.reasons.join('、')||'品質点検を通過'}${hour.note?' ｜ '+hour.note:''}`;
 $('override-target').textContent=`${stamp(r.hour)} JST / ${r.channel} / 自動 ${labels[r.automatic_status]}${r.overridden?' / 人が上書き済み':''}`;
}
function frequency(){
 const width=$('frequency').clientWidth,mobile=width<600,H=mobile?245:220,l=43,right=mobile?48:63,t=32,b=H-30,w=width-l-right,count=end-begin+1;
 const points=result.hourly.filter(inside),values=points.filter(r=>r.frequency_hz!=null).map(r=>r.frequency_hz);
 const cf=calculated?.f,refs=[result.f0,cf].filter(v=>v!=null&&Number.isFinite(v));
 let low=Math.min(...values,...refs,4.3),high=Math.max(...values,...refs,5);
 const pad=Math.max(.04,(high-low)*.12);low=Math.max(0,low-pad);high+=pad;
 const x=h=>l+(h-begin+.5)*w/count,y=f=>b-(f-low)*(b-t)/(high-low);
 const massBase=$('mass-reference').value==='calculated'?cf:result.f0;
 let out=`<svg viewBox="0 0 ${width} ${H}" role="group" aria-label="固有振動数の推移"><text x="${l}" y="12">振動数 / Hz</text><text x="${width-right+4}" y="12">Δm/m</text>`;
 intervals.forEach((v,i)=>{if(v.end<begin||v.start>end)return;const a=Math.max(v.start,begin),z=Math.min(v.end,end),xx=x(a)-w/count/2,ww=(z-a+1)*w/count;
  out+=`<rect class="interval-band" x="${xx}" y="${t-12}" width="${ww}" height="${b-t+12}" fill="${i%2?'#efd9d4':'#dce9ed'}" fill-opacity=".58"/><text x="${Math.min(width-right-30,Math.max(l+2,xx+3))}" y="${t-2}" style="font-size:10px">${esc(v.name)}</text>`;
 });
 const rawStep=(high-low)/5,step=Math.pow(10,Math.floor(Math.log10(rawStep)))*([1,2,2.5,5,10].find(n=>n*Math.pow(10,Math.floor(Math.log10(rawStep)))>=rawStep)||10);
 for(let f=Math.ceil(low/step)*step;f<high;f+=step){if(f<=0)continue;out+=`<path d="M${l},${y(f)}H${width-right}" stroke="#dfe3e4"/><text x="${l-6}" y="${y(f)+4}" text-anchor="end">${f.toFixed(step<.1?2:1)}</text><text x="${width-right+5}" y="${y(f)+4}">${massBase==null?'—':fmt(((massBase/f)**2-1)*100,0)+'%'}</text>`;}
 if(cf!=null)out+=`<path class="calculated-line" data-frequency="${cf}" d="M${l},${y(cf)}H${width-right}" stroke="#626b70" stroke-dasharray="5 4"/><text x="${l+w/2}" y="12" text-anchor="middle">算定 ${fmt(cf,2)} Hz</text>`;
 if(selected&&selected.hour>=begin&&selected.hour<=end)out+=`<path class="selection-marker" data-hour="${selected.hour}" d="M${x(selected.hour)},${t-12}V${b}" stroke="#172a37" stroke-width="1.5"/>`;
 points.forEach(p=>{if(p.frequency_hz==null)return;const active=selected&&p.hour===selected.hour;out+=`<circle class="frequency-point${active?' selected':''}" data-hour="${p.hour}" tabindex="0" role="button" aria-label="${stamp(p.hour)} ${fmt(p.frequency_hz)} Hz" cx="${x(p.hour)}" cy="${y(p.frequency_hz)}" r="${active?4.5:mobile?2:2.4}" fill="#285c85"><title>${stamp(p.hour)} ${fmt(p.frequency_hz)} Hz</title></circle>`;});
 const tick=count<=12?2:count<=24?6:mobile?48:24;
 for(let h=begin;h<=end;h+=tick)out+=`<text x="${Math.max(l+14,Math.min(width-right-14,x(h)))}" y="${H-8}" text-anchor="middle">${count<=24?stamp(h).split(' ')[1]:date(h)}</text>`;
 $('frequency').innerHTML=out+'</svg>';
 $('frequency-note').textContent=`屋上RF / ${values.length}時間 / 実測 f₀ = ${fmt(result.f0)} Hz`;
 $('frequency').querySelectorAll('.frequency-point').forEach(el=>bindActivation(el,()=>{const h=Number(el.dataset.hour),r=result.rows.find(r=>r.hour===h&&C.data.roof_channels.includes(r.channel)&&r.frequency_hz!=null);selectRecord(h,r?.channel||C.data.roof_channels[0],true);}));
}
const reasonNames=['ファイルなし','欠損','張り付き','飽和','スパイク','時刻の飛び','大振幅'];
function filteredReviews(){
 const reasons=Array.from($('reason-filters').querySelectorAll('input:checked')).map(e=>e.value),status=$('filter').value,ch=$('channel-filter').value;
 return result.rows.filter(r=>inside(r)&&(status==='overrides'?r.overridden:status==='all'?r.status>0:r.status===Number(status))&&(ch==='all'||ch===r.channel)&&(!reasons.length||reasons.some(s=>r.reasons.some(v=>v.includes(s)))));
}
function renderReviews(){
 const rows=filteredReviews();$('review-caption').textContent=`表1　確認する記録 / ${rows.length}件`;
 $('reviews').innerHTML=rows.map(r=>`<tr tabindex="0" role="button" data-hour="${r.hour}" data-channel="${esc(r.channel)}" aria-label="${esc(stamp(r.hour)+' '+r.channel+' '+labels[r.status])}" aria-selected="${Boolean(selected&&selected.hour===r.hour&&(selected.channel===r.channel||selected.allChannels))}"><td>${stamp(r.hour)}</td><td>${esc(r.channel)}</td><td class="status${r.status}">${labels[r.status]}${r.overridden?'＊':''}</td><td>${esc(r.reasons.join('、')||'点検を通過')}${r.memo?'<br>'+esc(r.memo):''}</td></tr>`).join('')||'<tr><td colspan="4">該当する記録なし</td></tr>';
 $('reviews').querySelectorAll('tr[data-hour]').forEach(el=>bindActivation(el,()=>selectRecord(Number(el.dataset.hour),el.dataset.channel)));
}
function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const calcInputMap={structure:'structure',structureName:'structure-name',floors:'floors',storyHeight:'story-height',height:'height',formula:'formula'};
function syncCalc(){for(const [k,id] of Object.entries(calcInputMap))$(id).value=calc[k];$('structure-name-field').hidden=calc.structure!=='other';coefficientFields();updateCalculation();}
function coefficientFields(){
 let fields=calc.formula==='code'?[['alpha','α / S造・木造部分の高さ比',0,1,.1],['c0','基礎係数 / s/m',.0001,null,.001],['c1','α の係数 / s/m',0,null,.001]]:calc.formula==='sdof'?[['E','ヤング係数 E / N/m²',1,null,1000000000],['I','断面二次モーメント I / m⁴',1e-12,null,.0001],['columns','柱本数',1,null,1],['weight','単位面積あたりの重さ / N/m²',1,null,100],['area','各階の床面積 / m²',.1,null,1],['g','重力加速度 g / m/s²',.1,null,.00001]]:[['a',calc.formula==='floors'?'係数 a / s/階':'係数 a',.00001,null,.001],...(calc.formula==='free'?[['b','指数 b',null,null,.1]]:[])];
 $('coefficient-fields').innerHTML=fields.map(([k,label,min,max,step])=>`<label>${label}<input type="number" data-calc="${k}" id="calc-${k}" value="${calc[k]}" ${min==null?'':`min="${min}"`} ${max==null?'':`max="${max}"`} step="${step}"></label>`).join('');
 $('coefficient-fields').querySelectorAll('input').forEach(el=>el.addEventListener('input',()=>{if(!editing)return;calc[el.dataset.calc]=el.value===''?NaN:Number(el.value);updateCalculation();}));
}
function updateCalculation(){
 try{calculated=B.calculate(calc);const ratio=result?.f0==null?'未算出':fmt(result.f0/calculated.f,3);$('calculation-result').textContent=`T = ${fmt(calculated.T)} s　 f = ${fmt(calculated.f)} Hz　 f₀/f = ${ratio}`;save('calculation',calc);}catch(e){calculated=null;$('calculation-result').textContent=e.message;}
 if(result){frequency();selectionText();}
}
function defaultStructure(){const s=calc.structure;calc.alpha=['S','wood'].includes(s)?1:0;calc.formula=s==='wood'?'floors':'code';calc.a=s==='wood'?.06:s==='S'?.03:.02;calc.c0=.02;calc.c1=.01;}
function options(id,obj){$(id).innerHTML=Object.keys(obj).map(name=>`<option value="${esc(name)}">${esc(name)}</option>`).join('');}
function renderIntervals(){
 $('intervals').innerHTML=intervals.map((v,i)=>`<div class="interval-row"><label>名前<input data-interval="${i}" data-field="name" value="${esc(v.name)}" maxlength="80"></label><label>開始 / JST<input data-interval="${i}" data-field="start" type="datetime-local" step="3600" min="${localTime(0)}" max="${localTime(S.hours-1)}" value="${localTime(v.start)}"></label><label>終了 / JST<input data-interval="${i}" data-field="end" type="datetime-local" step="3600" min="${localTime(0)}" max="${localTime(S.hours-1)}" value="${localTime(v.end)}"></label><button type="button" data-delete="${i}">削除</button></div>`).join('');
 $('intervals').querySelectorAll('input').forEach(el=>el.addEventListener('change',()=>{if(!editing)return;const i=Number(el.dataset.interval),field=el.dataset.field,next={...intervals[i],[field]:field==='name'?el.value.trim():fromLocal(el.value)};
  if(!next.name||!Number.isInteger(next.start)||!Number.isInteger(next.end)||next.start<0||next.end>=S.hours||next.end<next.start){notify('区間の名前と時刻を確認してください。');renderIntervals();return;}intervals[i]=next;save('intervals:'+datasetKey,intervals);frequency();}));
 $('intervals').querySelectorAll('button').forEach(el=>el.addEventListener('click',()=>{if(!editing)return;intervals.splice(Number(el.dataset.delete),1);save('intervals:'+datasetKey,intervals);renderIntervals();frequency();}));
}
const thresholdLabels={missing_bad_fraction:['使えないとする欠損の割合',.001,1],flat_run_samples:['張り付きの連続標本数',1,null],sensor_limit:['飽和の絶対値 / '+C.data.unit,.001,null],saturation_fraction:['飽和とする割合',.001,1],spike_sigma:['スパイクの倍率',1,null],spike_minimum:['スパイクの最小値 / '+C.data.unit,.001,null],event_rms:['大振幅のRMS / '+C.data.unit,.001,null],time_tolerance_seconds:['時刻のずれの許容値 / s',.001,null]};
function thresholdFields(){
 $('threshold-fields').innerHTML=Object.entries(thresholdLabels).map(([k,[label,step,max]])=>`<label>${label}<input type="number" data-threshold="${k}" value="${q[k]}" min="${step}" step="${step}" ${max?'max="'+max+'"':''}></label>`).join('');
 $('threshold-fields').querySelectorAll('input').forEach(el=>el.addEventListener('input',()=>{if(!editing)return;const next={...q,[el.dataset.threshold]:el.value===''?NaN:Number(el.value)};if(!validQ(next)){el.setCustomValidity('正の値と割合の範囲を確認');return;}el.setCustomValidity('');q=next;save('thresholds',q);refresh();}));
}
function toggleEditing(value){editing=value;$('edit-mode').checked=value;document.body.classList.toggle('editing',value);$('calculation-fields').disabled=!value;document.querySelectorAll('.edit-only input,.edit-only select,.edit-only button').forEach(e=>e.disabled=!value);}
for(const id of ['range-start','range-end'])$(id).max=S.hours-1;
$('day').options[0].textContent=`${Math.ceil(S.hours/24)}日間すべて`;
for(let day=0;day<Math.ceil(S.hours/24);day++){const op=document.createElement('option');op.value=day;op.textContent=date(day*24);$('day').append(op);}
S.channels.forEach(ch=>{const op=document.createElement('option');op.value=ch;op.textContent=ch;$('channel-filter').append(op);});
$('reason-filters').innerHTML=reasonNames.map(s=>`<label class="chip"><input type="checkbox" value="${s}">${s}</label>`).join('');
$('range-start').addEventListener('input',()=>setRange(Math.min(Number($('range-start').value),end),end));
$('range-end').addEventListener('input',()=>setRange(begin,Math.max(begin,Number($('range-end').value))));
$('day').addEventListener('change',()=>{if($('day').value==='custom')return;const start=$('day').value==='all'?0:Number($('day').value)*24;setRange(start,$('day').value==='all'?S.hours-1:Math.min(start+23,S.hours-1));});
for(const id of ['filter','channel-filter','reason-filters'])$(id).addEventListener('change',renderReviews);
$('edit-mode').addEventListener('change',()=>toggleEditing($('edit-mode').checked));
$('mass-reference').addEventListener('change',frequency);
for(const [k,id] of Object.entries(calcInputMap))$(id).addEventListener(['structure','formula'].includes(k)?'change':'input',()=>{
 if(!editing)return;calc[k]=['structure','structureName','formula'].includes(k)?$(id).value:$(id).value===''?NaN:Number($(id).value);
 if(k==='floors'||k==='storyHeight'){calc.height=calc.floors*calc.storyHeight;$('height').value=calc.height;}
 if(k==='structure'){defaultStructure();syncCalc();return;}
 if(k==='formula'){if(calc.formula==='floors')calc.a=.06;else if(['height','free'].includes(calc.formula))calc.a=calc.structure==='S'?.03:.02;coefficientFields();}
 $('structure-name-field').hidden=calc.structure!=='other';updateCalculation();
});
$('save-calculation').addEventListener('click',()=>{if(!editing)return;try{const name=$('calculation-name').value.trim();if(!name)throw Error('設定名を入力');const v=B.validate(calc);calcPresets={...calcPresets,[name]:v};save('calculation-presets',calcPresets);options('calculation-presets',calcPresets);$('calculation-presets').value=name;notify('算定の設定を保存しました。');}catch(e){notify(e.message);}});
$('load-calculation').addEventListener('click',()=>{if(!editing)return;calc={...calcPresets[$('calculation-presets').value]};$('calculation-name').value=$('calculation-presets').value;syncCalc();});
$('export-calculation').addEventListener('click',()=>{if(!editing)return;try{B.calculate(calc);download('building-settings.json',JSON.stringify({schemaVersion:1,name:$('calculation-name').value,settings:calc},null,2),'application/json');}catch(e){notify(e.message);}});
$('import-calculation').addEventListener('change',async e=>{if(!editing||!e.target.files[0])return;try{const file=e.target.files[0];if(file.size>100000)throw Error('JSONは100KB以下');const obj=JSON.parse(await file.text());if(obj.schemaVersion!==1)throw Error('JSONの形式が不正');const value=B.validate(obj.settings);B.calculate(value);calc=value;$('calculation-name').value=String(obj.name||'読み込んだ設定').slice(0,80);syncCalc();notify('JSONから算定の設定を読み込みました。');}catch(e){notify('読み込みできません：'+e.message);}e.target.value='';});
$('add-interval').addEventListener('click',()=>{if(!editing)return;intervals.push({name:'区間'+(intervals.length+1),start:begin,end});save('intervals:'+datasetKey,intervals);renderIntervals();frequency();});
$('save-override').addEventListener('click',()=>{if(!editing)return;const r=rowFor();if(!r){notify('記録を選択してください。');return;}overrides[key(r)]={status:Number($('override-status').value),memo:$('override-memo').value.trim()};save('overrides:'+datasetKey,overrides);refresh();notify('人の判定を保存しました。');});
$('remove-override').addEventListener('click',()=>{if(!editing||!rowFor())return;delete overrides[key(rowFor())];save('overrides:'+datasetKey,overrides);refresh();notify('自動判定に戻しました。');});
function csvOverrides(){const cell=s=>'"'+String(s??'').replace(/"/g,'""')+'"';return '\uFEFF'+[['日時','チャンネル','自動判定','人の判定','理由','メモ'],...result.rows.filter(r=>r.overridden).map(r=>[localTime(r.hour)+'+09:00',r.channel,labels[r.automatic_status],labels[r.status],r.reasons.join('、'),r.memo])].map(row=>row.map(cell).join(',')).join('\r\n');}
$('export-overrides').addEventListener('click',()=>{if(editing)download('manual-decisions.csv',csvOverrides(),'text/csv;charset=utf-8');});
$('save-thresholds').addEventListener('click',()=>{if(!editing)return;const name=$('threshold-name').value.trim();if(!name){notify('閾値の組の名前を入力');return;}thresholdPresets={...thresholdPresets,[name]:{...q}};save('threshold-presets',thresholdPresets);options('threshold-presets',thresholdPresets);$('threshold-presets').value=name;notify('閾値の組を保存しました。');});
$('load-thresholds').addEventListener('click',()=>{if(!editing||!thresholdPresets[$('threshold-presets').value])return;q={...thresholdPresets[$('threshold-presets').value]};save('thresholds',q);thresholdFields();refresh();});
$('reset-thresholds').addEventListener('click',()=>{if(!editing)return;q={...defaultQ};save('thresholds',q);thresholdFields();refresh();notify('閾値を既定に戻しました。');});
$('version').textContent=`v${D.processing.code_version} / 入力 SHA-256 ${D.processing.input_sha256.slice(0,16)}…`;
// 画面には処理の識別子と実行環境だけを出す。
$('processing').innerHTML=`<pre>${esc(JSON.stringify({code_version:D.processing.code_version,code_sha256:D.processing.code_sha256,input_sha256:datasetKey,config_sha256:D.processing.config_sha256,runtime:D.processing.runtime},null,2))}</pre>`;
options('calculation-presets',calcPresets);options('threshold-presets',thresholdPresets);thresholdFields();renderIntervals();result=R.recalculate(D,q,overrides);syncCalc();toggleEditing(false);render();
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(render,100);});
if(isTest)setTimeout(selftest,100);
function selftest(){
 const checks=[],check=(name,fn)=>{try{if(!fn())throw Error('条件不一致');checks.push({name,pass:true});}catch(e){checks.push({name,pass:false,error:e.message});}};
 const fire=(id,type='change')=>$(id).dispatchEvent(new Event(type,{bubbles:true}));
 check('既定のPython/JS全判定・理由が一致',()=>{const v=R.recalculate(D,defaultQ);return v.rows.every((r,i)=>r.status===D.quality[i].status&&JSON.stringify(r.reasons)===JSON.stringify(D.quality[i].reasons));});
 check('プルダウンから3表示と両つまみが追従',()=>{$('day').value='1';fire('day');return begin===24&&end===47&&$('range-start').value==='24'&&$('range-end').value==='47'&&$('quality').querySelectorAll('.quality-cell').length===24*S.channels.length&&Array.from($('frequency').querySelectorAll('circle')).every(el=>Number(el.dataset.hour)>=24&&Number(el.dataset.hour)<=47)&&filteredReviews().every(inside);});
 check('両つまみから1時間刻みの自由期間',()=>{$('range-start').value=27;fire('range-start','input');$('range-end').value=33;fire('range-end','input');return begin===27&&end===33&&$('day').value==='custom'&&$('quality').querySelectorAll('.quality-cell').length===7*S.channels.length;});
 check('1時間だけの範囲を表示',()=>{setRange(30,30);return $('quality').querySelectorAll('.quality-cell').length===S.channels.length&&!$('frequency').innerHTML.includes('NaN');});
 setRange(0,S.hours-1);
 check('短冊から縦印・点・振動数・判定・理由へ連動',()=>{$('quality').querySelector('[data-hour="0"][data-channel="RF-X"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));return selected.hour===0&&!!$('frequency').querySelector('.selection-marker')&&!!$('frequency').querySelector('.frequency-point.selected')&&$('frequency-selection').textContent.includes('Hz')&&$('frequency-selection').textContent.includes('使える');});
 check('グラフから短冊へ逆連動',()=>{const p=$('frequency').querySelector('[data-hour="1"]');p.dispatchEvent(new MouseEvent('click',{bubbles:true}));return selected.hour===1&&$('quality').querySelectorAll('.selected').length===S.channels.length;});
 check('一覧の選択が両グラフへ連動',()=>{const tr=$('reviews').querySelector('tr[data-hour]');tr.click();return !!$('frequency').querySelector('.selection-marker')&&!!$('quality').querySelector('.selected');});
 check('閲覧中は算定と編集が無効',()=>!editing&&$('calculation-fields').disabled&&$('save-override').disabled);
 toggleEditing(true);
 check('構造の既定と高さの自動計算',()=>{$('structure').value='S';fire('structure');$('floors').value=2;fire('floors','input');$('story-height').value=6;fire('story-height','input');return calc.alpha===1&&calc.height===12&&Math.abs(calculated.T-.36)<1e-10;});
 check('高さの直接上書き',()=>{$('height').value=15;fire('height','input');return calc.height===15&&Math.abs(calculated.T-.45)<1e-10;});
 check('全5算定式と基準線が切り替わる',()=>['code','height','floors','sdof','free'].every(f=>{$('formula').value=f;fire('formula');return calculated.f>0&&Number($('frequency').querySelector('.calculated-line').dataset.frequency)===calculated.f;}));
 check('実測/算定のΔm/m基準切替',()=>{const before=$('frequency').textContent;$('mass-reference').value='calculated';fire('mass-reference');return before!==$('frequency').textContent;});
 check('理由の複数選択とチャンネル',()=>{const chips=$('reason-filters').querySelectorAll('input');chips[0].checked=true;chips[1].checked=true;$('channel-filter').value='RF-X';fire('reason-filters');return filteredReviews().every(r=>r.channel==='RF-X'&&r.reasons.some(s=>s.includes('ファイルなし')||s.includes('欠損')));});
 $('reason-filters').querySelectorAll('input').forEach(e=>e.checked=false);$('channel-filter').value='all';$('filter').value='all';
 check('閾値でその場で再判定し既定へ復元',()=>{const n=result.rows.filter(r=>r.status>0).length;const el=$('threshold-fields').querySelector('[data-threshold="event_rms"]');el.value=.001;el.dispatchEvent(new Event('input'));const changed=result.rows.filter(r=>r.status>0).length>n;$('reset-thresholds').click();return changed&&q.event_rms===defaultQ.event_rms;});
 check('人の上書きとCSV・自動判定へ復元',()=>{selectRecord(0,'RF-X');$('override-status').value=2;$('override-memo').value='検証,メモ';$('save-override').click();const okay=rowFor().overridden&&rowFor().status===2&&csvOverrides().includes('検証,メモ');$('remove-override').click();return okay&&!rowFor().overridden;});
 check('区間追加・名前変更・削除',()=>{const n=intervals.length;$('add-interval').click();const el=$('intervals').querySelector(`[data-interval="${n}"][data-field="name"]`);el.value='確認区間';el.dispatchEvent(new Event('change'));const ok=intervals.length===n+1&&$('frequency').textContent.includes('確認区間');$('intervals').querySelector(`[data-delete="${n}"]`).click();return ok&&intervals.length===n;});
 check('保存組の復元',()=>{calc={...B.base};syncCalc();$('calculation-name').value='自己検査';$('save-calculation').click();calc.height=30;syncCalc();$('calculation-presets').value='自己検査';$('load-calculation').click();return calc.height===B.base.height;});
 check('不正JSON設定を拒否',()=>{try{B.validate({...B.base,height:-1});return false;}catch(e){return true;}});
 check('localStorageの読み書き',()=>{const k=keyPrefix+'selftest';try{localStorage.setItem(k,'ok');const ok=localStorage.getItem(k)==='ok';localStorage.removeItem(k);return ok;}catch(e){return false;}});
 // 検査後は通常の初期表示へ戻し、結果だけ残す。
 q={...defaultQ};overrides={};calc={...B.base};selected=null;begin=0;end=S.hours-1;$('filter').value='all';$('mass-reference').value='measured';result=R.recalculate(D,q);syncCalc();thresholdFields();toggleEditing(false);notify('');render();
 check('横にはみ出さずSVGも有限値',()=>document.documentElement.scrollWidth<=window.innerWidth&&!Array.from(document.querySelectorAll('svg')).some(el=>/NaN|Infinity/.test(el.outerHTML)));
 const pre=document.createElement('pre');pre.id='selftest-result';pre.dataset.passed=checks.every(c=>c.pass)?'true':'false';pre.textContent=JSON.stringify({passed:checks.every(c=>c.pass),checks},null,2);document.querySelector('main').append(pre);window.SELFTEST_RESULT={passed:checks.every(c=>c.pass),checks};
}
})();
