'use strict';
(() => {
const D=window.OBS_DATA;
if(!D){document.getElementById('numbers').textContent='集計データなし。run.py を実行する。';return;}
const S=D.summary,C=D.processing.config;
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=x=>x==null?'未評価':(x*100).toFixed(1)+'%';
const fmt=(x,n=3)=>x==null?'未算出':x.toFixed(n);
const date=h=>{const d=new Date(new Date(S.start).getTime()+h*3600000+9*3600000);return `${d.getUTCMonth()+1}/${String(d.getUTCDate()).padStart(2,'0')}`;};
const stamp=r=>`${date(r.hour)} ${String(r.hour%24).padStart(2,'0')}:00`;
const metric=(label,value,sub)=>`<div class="metric"><div class="metric-label">${label}</div><div class="metric-value">${value}</div><div class="metric-sub">${sub}</div></div>`;
$('numbers').innerHTML=metric('対象期間',`${Math.ceil(S.hours/24)}<small>日間</small>`,`${date(0)} → ${date(S.hours-1)} / JST`)+metric('予定した時間',`${S.hours}<small>時間</small>`,'各時刻の先頭5分')+metric('使える割合',pct(S.usable/S.total),`${S.usable} / ${S.total} 時間×ch`)+metric('確認する時間',`${S.review_hours}<small>時間</small>`,`${S.review_cells} 件の時間×chを保留`)+metric('判定の当たり　適合率 / 再現率',S.metrics?`${S.metrics.precision==null?'-':S.metrics.precision.toFixed(2)}<small>/</small>${S.metrics.recall==null?'-':S.metrics.recall.toFixed(2)}`:'未評価',S.metrics?`正解の印と照合：見逃し ${S.metrics.fn}・誤検出 ${S.metrics.fp}`:'正解付きダミーでのみ評価');
if(!S.dummy){document.querySelector('.eyebrow').firstChild.textContent='入力データの品質点検 ';document.title='観測記録の健康診断';}
for(let day=0;day<Math.ceil(S.hours/24);day++){let option=document.createElement('option');option.value=day;option.textContent=date(day*24)+' の24時間';$('day').append(option);}
if(window.innerWidth<600){const first=D.quality.find(r=>r.status>0);$('day').value=String(first?Math.floor(first.hour/24):0);}
let selectedHour=null;
const colors=['#4c8066','#d8b655','#b65b50'];
function quality(){
 const width=$('quality').clientWidth,mobile=width<600;
 const begin=$('day').value==='all'?0:Number($('day').value)*24;
 const end=$('day').value==='all'?S.hours:Math.min(S.hours,begin+24);
 const left=46,right=5,plot=width-left-right,height=89;
 let out=`<svg viewBox="0 0 ${width} ${height}" role="group" aria-label="時間とチャンネルごとの品質">`;
 S.channels.forEach((ch,j)=>{
  out+=`<text x="0" y="${24+j*18}">${esc(ch)}</text>`;
  D.quality.filter(r=>r.channel===ch&&r.hour>=begin&&r.hour<end).forEach(r=>{
   const label=`${stamp(r)} ${r.channel} ${r.label}：${r.reasons.join('、')||'点検を通過'}`;
   out+=`<rect class="quality-cell" tabindex="0" role="button" aria-label="${esc(label)}" data-hour="${r.hour}" data-channel="${esc(ch)}" x="${left+(r.hour-begin)*plot/(end-begin)}" y="${12+j*18}" width="${Math.max(.6,plot/(end-begin)-.35)}" height="14" fill="${colors[r.status]}"><title>${esc(label)}</title></rect>`;
  });
 });
 const step=end-begin<=24?6:(mobile?48:24);
 for(let h=begin;h<end;h+=step)out+=`<text x="${left+(h-begin)*plot/(end-begin)}" y="83">${step<24?String(h%24).padStart(2,'0')+':00':date(h)}</text>`;
 out+='</svg>';$('quality').innerHTML=out;
 const show=el=>{const r=D.quality.find(r=>r.hour===Number(el.dataset.hour)&&r.channel===el.dataset.channel);selectedHour=r.hour;$('selection').textContent=`${stamp(r)} JST ｜ ${r.channel} ｜ ${r.label} ｜ ${r.reasons.join('、')||'品質点検を通過'}${r.frequency_hz==null?'':` ｜ ${fmt(r.frequency_hz)} Hz`}`;renderReviews();};
 document.querySelectorAll('.quality-cell').forEach(el=>{el.addEventListener('click',()=>show(el));el.addEventListener('mouseenter',()=>{$('selection').textContent=el.getAttribute('aria-label');});el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();show(el);}});});
}
function frequency(){
 const width=$('frequency').clientWidth,mobile=width<600,H=mobile?228:200;
 const l=mobile?38:46,r=mobile?47:68,t=27,b=H-28,w=width-l-r;
 const vals=D.hourly.filter(x=>x.frequency_hz!=null).map(x=>x.frequency_hz);
 const low=Math.min(4.25,...vals,S.approximate_frequency_hz)-.025,high=Math.max(5.02,...vals,S.approximate_frequency_hz)+.025;
 const x=h=>l+h*w/(S.hours-1),y=f=>b-(f-low)*(b-t)/(high-low);
 let out=`<svg viewBox="0 0 ${width} ${H}" role="img" aria-label="使用可能な屋上の波形から推定した振動数。積雪期間に低下し、その後戻る。地震の時間は除外。"><text x="${l}" y="12">振動数 / Hz</text><text x="${width-r+5}" y="12">Δm/m</text>`;
 for(let f=4.3;f<high;f+=.2){out+=`<path d="M${l},${y(f)}H${width-r}" stroke="#e1e4e5"/><text x="${l-6}" y="${y(f)+4}" text-anchor="end">${f.toFixed(1)}</text><text x="${width-r+6}" y="${y(f)+4}">${S.f0==null?'':((S.f0/f)**2*100-100).toFixed(0)+'%'}</text>`;}
 const approx=S.approximate_frequency_hz;
 out+=`<path d="M${l},${y(approx)}H${width-r}" stroke="#626b70" stroke-dasharray="5 4"/><text class="halo" x="${S.model?x(S.model.snow_peak_hour-(mobile?0:12)):l+6}" y="${y(approx)-6}" text-anchor="${S.model?'middle':'start'}" style="fill:#424a4e">${mobile?'略算':'略算 T≒0.02H →'} ${approx.toFixed(2)} Hz</text>`;
 const model=S.model;
 if(model){
  const xs=x(model.snow_start_hour),xe=x(model.snow_end_hour);
  out+=`<path d="M${xs},${t+8}V${t+1}H${xe}V${t+8}" stroke="#626b70" fill="none"/><text x="${(xs+xe)/2}" y="${t-4}" text-anchor="middle">積雪の設定期間</text>`;
  const eq=x(model.earthquake_hour);
  out+=`<path d="M${eq},${t+12}V${b}" stroke="#242a2d" stroke-dasharray="2 4"/><text class="halo" x="${eq+5}" y="${b-7}" style="fill:#242a2d">地震（この時間は除外）</text>`;
 }
 D.hourly.forEach(p=>{if(p.frequency_hz!=null){out+=`<circle cx="${x(p.hour)}" cy="${y(p.frequency_hz)}" r="${mobile?1.7:2.1}" fill="#285c85"><title>${stamp(p)} ${fmt(p.frequency_hz)} Hz / Δm/m ${pct(p.mass_change_fraction)} ${esc(p.note)}</title></circle>`;}});
 for(let h=0;h<S.hours;h+=mobile?48:24)out+=`<text x="${x(h)}" y="${H-8}" text-anchor="middle">${date(h)}</text>`;
 out+='</svg>';$('frequency').innerHTML=out;
}
$('frequency-note').textContent=`屋上RF / ${S.usable_hours}時間で推定 / f₀ = ${fmt(S.f0)} Hz`;
$('assumption').textContent=`略算 T ≒ 0.02H、H = ${C.model.height_m} m。f₀は最初の${S.baseline_hours}時間の中央値。Δm/m = (f₀/f)² − 1 は剛性一定での目安であり、温度や剛性の変化でも値が動く。`;
function renderReviews(){
 const filter=$('filter').value;
 const rows=D.review.filter(r=>filter==='all'||r.status===Number(filter));
 $('reviews').innerHTML=rows.map(r=>`<tr${selectedHour===r.hour?' aria-selected="true"':''}><td>${stamp(r)}</td><td>${esc(r.channel)}</td><td class="status${r.status}">${esc(r.label)}</td><td>${esc(r.reasons.join('、'))}</td></tr>`).join('')||'<tr><td colspan="4">該当する記録なし</td></tr>';
 $('review-caption').textContent=`表1　品質点検で保留した記録 / ${rows.length}件`;
 if(selectedHour!=null){const target=Array.from($('reviews').children).find(tr=>tr.getAttribute('aria-selected')==='true');if(target)target.scrollIntoView({block:'nearest'});}
}
const M=S.metrics;
$('evaluation').textContent=M?`正解付きダミーの720件で評価：検出 ${M.tp}、見逃し ${M.fn}、誤検出 ${M.fp}。理由も一致 ${M.reason_correct}/${M.reason_total}。振動数の平均絶対誤差 ${fmt(M.frequency_mae_hz)} Hz。実データの精度は未評価。`:'統計値だけでは波形品質や振動数を確かめられない。正解ラベルのない入力の精度は未評価。';
$('version').textContent=`v${D.processing.code_version} / 入力 SHA-256 ${D.processing.input_sha256.slice(0,16)}…`;
$('processing').innerHTML=`<p>入力ごとのSHA-256、全設定、ソースのSHA-256、実行環境を results/run_log.json に記録。欠損の補間や自動修復は行わない。</p><pre>${esc(JSON.stringify(D.processing,null,2))}</pre>`;
$('day').addEventListener('change',quality);$('filter').addEventListener('change',renderReviews);
let timer;window.addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(()=>{quality();frequency();},100);});
quality();frequency();renderReviews();
})();
