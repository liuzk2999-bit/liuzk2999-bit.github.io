'use strict';
const glyphs={
 search:'<circle cx="10.5" cy="10.5" r="6.7"/><path d="m16 16 5 5"/>',
 install:'<path d="M12 3v12m-5-5 5 5 5-5M4 14v6h16v-6"/>',
 share:'<path d="M9 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4M13 3h8v8M21 3 10 14"/>',
 heart:'<path d="M12 20.5 4 13C-2 6.9 6 0 12 6.4 18 0 26 6.9 20 13Z"/>',
 play:'<path d="M6 4Q6 2 8 3L21 11Q22 12 21 13L8 21Q6 22 6 20Z" stroke="none" fill="currentColor"/>',
 pause:'<path d="M8 5v14M16 5v14" stroke-width="4"/>',
 eq:'<path d="M5 3v5m0 6v7M12 3v11m0 5v2m7-18v3m0 6v9"/><circle cx="5" cy="11" r="2.5"/><circle cx="12" cy="16.5" r="2.5"/><circle cx="19" cy="9" r="2.5"/>',
 next:'<path fill="currentColor" stroke="none" d="M4 4.5 16 12 4 19.5Z"/><path d="M18 5v14" stroke-width="2.8"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 comment:'<path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-6 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8 9h8m-8 4h5"/>',
 seq:'<path d="m15 2 4 4-4 4M19 6H8Q3 6 3 11v2m6 9-4-4 4-4m-4 4h11q5 0 5-5v-2"/>',
 shuffle:'<path d="M3 6c8 0 10 12 17 12M3 18c3 0 5-2 7-4M14 9q3-3 6-3m-3-3 3 3-3 3m0 6 3 3-3 3"/>',
 sort:'<path d="M3 6h11M3 11h8M3 16h5m10-11v15m-4-4 4 4 4-4"/>',
 up:'<path d="M5 15 12 8l7 7"/>',
 playing:'<path d="M4 9v6M9 4v16M14 6v12M19 8v8" stroke-width="2.6"/>'
};
glyphs.prev='<g transform="rotate(180 12 12)">'+glyphs.next+'</g>';
glyphs.loop=glyphs.seq+'<path d="m11 11 1-1v4"/>';
function icon(name){return '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+glyphs[name]+'</svg>'}
document.querySelectorAll('[data-icon]').forEach(n=>n.outerHTML=icon(n.dataset.icon));
function savedList(key){
 try{const a=JSON.parse(localStorage.getItem(key));return Array.isArray(a)?a:[]}catch{return []}
}
try{localStorage.removeItem('gh_token')}catch{}
const liveSite=location.origin==='https://liuzk2999-bit.github.io';
const OWNER='liuzk2999-bit',REPO='liuzk2999-bit.github.io';
let songs=[],idx=-1,tab='all',mode=localStorage.getItem('mode')||'seq';
let sharedIdx=-1,sharedHandled=false;
let favs=savedList('favs');
let sortMode='plays'; /* 每次打开默认按实际点击播放次数排序，次数多自动在最上面 */
const songKey=s=>s.localId||s.url||s.title;
/* ===== 全站统一播放量：Abacus 免费计数 API（所有访客总和） =====
   每首歌一个计数器 + 网站总播放一个计数器；实际出声才 hit。
   限流 30次/10秒/IP：请求走调度队列（hit 优先），读数后台分批+本地缓存；
   断网/失败的 hit 存本地队列稍后补报，界面仅显示服务已确认的读数。 */
const ABACUS='https://abacus.jasoncameron.dev/hit/',ABACUS_GET='https://abacus.jasoncameron.dev/get/',AB_NS='zack-music-liuzk2999';
function cyrb53(str,seed){let h1=0xdeadbeef^(seed||0),h2=0x41c6ce57^(seed||0);
 for(let i=0;i<str.length;i++){const ch=str.charCodeAt(i);h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677)}
 h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);
 h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
 return 4294967296*(2097151&h2)+(h1>>>0)}
const globalKey=s=>'s-'+cyrb53(s.url||s.title,7).toString(16)+'-'+cyrb53(s.url||s.title,131).toString(16);
let globalCounts={},globalTotal=null,globalStarted=false;
try{const c=JSON.parse(localStorage.getItem('globalPlayCache')||'null');
 if(c){globalCounts=c.counts||{};globalTotal=(typeof c.total==='number')?c.total:null}}catch(e){}
let pendingHits=[];try{pendingHits=JSON.parse(localStorage.getItem('pendingGlobalHits')||'[]')}catch(e){}

function savePending(){try{localStorage.setItem('pendingGlobalHits',JSON.stringify(pendingHits))}catch(e){}}
function saveGlobalCache(){try{localStorage.setItem('globalPlayCache',JSON.stringify({counts:globalCounts,total:globalTotal,ts:Date.now()}))}catch(e){}}
const abQueue=[];let abRunning=0;const abStarts=[];
function abacusFetch(url,priority){return new Promise((resolve,reject)=>{
 const task={url,resolve,reject};if(priority)abQueue.unshift(task);else abQueue.push(task);abPump()})}
function abPump(){
 while(abRunning<6&&abQueue.length){
  const now=Date.now();if(now<blockedUntil){schedulePump(blockedUntil-now+10);return}while(abStarts.length&&now-abStarts[0]>10200)abStarts.shift();
  if(abStarts.length>=26){schedulePump(10200-(now-abStarts[0])+50);return}
  const task=abQueue.shift();abStarts.push(now);abRunning++;
  const ctl=('AbortController' in window)?new AbortController():null;
  const timer=ctl?setTimeout(()=>ctl.abort(),7000):null;
  fetch(task.url,ctl?{signal:ctl.signal}:undefined).then(async r=>{
   if(timer)clearTimeout(timer);
   if(r.status===404&&task.url.startsWith(ABACUS_GET)){task.resolve(0);return}
   if(r.status===429){blockedUntil=Date.now()+11000;task.reject(Error('rate limited'));return}
   if(!r.ok)throw new Error(r.status);
   const d=await r.json();if(!Number.isSafeInteger(+d.value)||+d.value<0)throw Error('counter unavailable');task.resolve(+d.value);
  }).catch(e=>{if(timer)clearTimeout(timer);task.reject(e)})
  .finally(()=>{abRunning--;abPump()});
 }}
let flushingHits=false;
async function flushHits(){
 if(flushingHits||!pendingHits.length)return;flushingHits=true;
 while(pendingHits.length){
  const k=pendingHits[0];
  try{const v=await abacusFetch(ABACUS+AB_NS+'/'+k,true);
   pendingHits.shift();savePending();
   if(k==='total-plays')globalTotal=v;else globalCounts[k]=v;
   saveGlobalCache();render();
  }catch(e){setTimeout(()=>{flushingHits=false;flushHits()},30000);return}
 }
 flushingHits=false;
}
let globalRenderTimer=null;
function renderSoon(){if(globalRenderTimer)return;
 globalRenderTimer=setTimeout(()=>{globalRenderTimer=null;saveGlobalCache();saveCountTimes();render()},800)}
// 读取失败时保留上次确认的值。短时间重访不重复查询整张歌单。
let countsAt={},lastTotalRead=0;
try{countsAt=JSON.parse(localStorage.getItem('trackCountTimes')||'{}')||{}}catch{}
const fetchingCounts=new Set();
let pumpTimer,blockedUntil=0;
function schedulePump(delay){
 if(pumpTimer)return;
 pumpTimer=setTimeout(()=>{pumpTimer=0;abPump()},delay)
}
function saveCountTimes(){
 try{localStorage.setItem('trackCountTimes',JSON.stringify(countsAt))}catch{}
}
async function refreshCounts(){
 if(!liveSite||document.hidden||!navigator.onLine)return;
 const now=Date.now();
 if(now-lastTotalRead>=58000){
  lastTotalRead=now;
  abacusFetch(ABACUS_GET+AB_NS+'/total-plays',true).then(v=>{
   globalTotal=Math.max(v,globalTotal||0);saveGlobalCache();renderSoon()
  }).catch(()=>{})
 }
 const tasks=[];
 for(const s of songs){
  const k=globalKey(s);
  if(fetchingCounts.has(k)||(k in globalCounts&&now-(+countsAt[k]||0)<900000))continue;
  fetchingCounts.add(k);
  tasks.push(abacusFetch(ABACUS_GET+AB_NS+'/'+k,false).then(v=>{
   globalCounts[k]=Math.max(v,globalCounts[k]||0);countsAt[k]=Date.now();renderSoon()
  }).catch(()=>{}).finally(()=>fetchingCounts.delete(k)))
 }
 if(tasks.length){await Promise.all(tasks);saveGlobalCache();saveCountTimes();renderSoon()}
}
function loadGlobalCounts(){
 if(!liveSite)return;
 if(!globalStarted){
  globalStarted=true;flushHits();setInterval(refreshCounts,60000);
  window.addEventListener('online',()=>{flushHits();refreshCounts()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshCounts()})
 }
 refreshCounts()
}
const playCountOf=s=>{const k=globalKey(s);
 if(k in globalCounts)return globalCounts[k];
 return (+s.playCount||0)};
let pendingPlayCount=-1,playSeq=0; /* 待确认的实际点播：音频真正开始出声(playing)才计1次，不管听完与否 */
function bumpPlay(i){const s=songs[i];if(!s||!liveSite){render();return}
 pendingHits.push(globalKey(s));pendingHits.push('total-plays');savePending();render();flushHits()}
function sortedIdx(){
 const scores=sortMode==='plays'?songs.map(playCountOf):null;
 return songs.map((s,i)=>i).sort((a,b)=>{
 if(scores){const d=scores[b]-scores[a];if(d)return d}
 const dd=String(songs[b].date||'').localeCompare(String(songs[a].date||''));return dd||a-b})}
const A=document.getElementById('audio'),$=id=>document.getElementById(id);
const fmt=s=>!Number.isFinite(s)?'0:00':Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
function dupInfo(song){
 const same=songs.filter(x=>x.title===song.title);
 if(same.length<2)return{kind:'unique',ver:1,total:1};
 const ver=same.findIndex(x=>x.url===song.url)+1;
 const fp=x=>x.hash||(x.size?'size:'+x.size:null);
 const mine=fp(song);
 const dup=mine?same.find(x=>x.url!==song.url&&fp(x)===mine):null;
 if(dup)return{kind:'dupfile',ver,total:same.length,dupVer:same.findIndex(x=>x.url===dup.url)+1};
 return{kind:'version',ver,total:same.length};
}
const themes=[
 ['全部',null],['诗词千年',/李白|苏轼|杜甫|陆游|李清照|黄鹤楼|春江|一蓑|锦瑟|牡丹亭|安得广厦|绿肥|天地一沙鸥/],
 ['江湖侠骨',/侠|江湖|金庸|狂妄|飞雪|凡人|大圣|笑傲|鲲鹏/],
 ['山河人文',/山河|五千年|唐宋|长安|崂山|江南|太平年|九州|万类|潮汐|天地|中天赋/],
 ['禅意梵音',/观音|观世音|梵音|佛|普陀|神通|紫气|紫阙|如来|成仙|财神|福禄|八仙|西游|三教/],
 ['心绪随笔',/心|梦|光|人生|花|星河|月|心事|独听|风|浮|飞黄|叶叶飞|民谣|纸鹤/]
];
let theme=0,featureIndex=-1,recents=savedList('recentTracks'),queueKeys=[],lastSearch='';
let busy=false,loadFailed=false,toastTimer,loadedAt=0;
const trackId=s=>globalKey(s);
function matchesTheme(s,n){return n===0||themes[n][1].test(s.title+' '+(s.style||''))}
function visibleIndexes(){
 const q=$('q').value.trim().toLowerCase(),liked=new Set(favs);
 const byKey=new Map(songs.map((s,i)=>[songKey(s),i]));
 const pool=tab==='recent'?recents.map(k=>byKey.get(k)).filter(i=>i!=null):sortedIdx();
 return pool.filter(i=>{
  const s=songs[i];
  return (tab!=='fav'||liked.has(songKey(s)))&&matchesTheme(s,theme)&&(!q||[s.title,s.style,s.lyrics].some(v=>v&&v.toLowerCase().includes(q)))
 });
}
function setTheme(n){theme=n;render()}
function setTab(t){tab=t;theme=0;$('q').value='';render()}
function clearFilters(){theme=0;$('q').value='';render()}
function remember(s){
 if(!s)return;
 const key=songKey(s);recents=[key,...recents.filter(k=>k!==key)].slice(0,100);
 try{localStorage.setItem('recentTracks',JSON.stringify(recents))}catch{}
}
function cycleSort(){sortMode=sortMode==='plays'?'newest':'plays';render()}
const fmtSize=n=>n?(n/1048576).toFixed(2)+' MB':'';
const lyricOverrides={};let songsSig='';
function adoptSongs(data){
 const oldKey=songs[idx]?.url,pending=songs[pendingPlayCount]?.url,shared=songs[sharedIdx]?.url;
 const blobs=new Map(songs.filter(x=>x._blob).map(s=>[s.url,s._blob]));
 songs=data;
 songs.forEach(x=>{
  if(blobs.has(x.url)){x._blob=blobs.get(x.url);blobs.delete(x.url)}
  if(Object.hasOwn(lyricOverrides,x.url)){
   if(x.lyrics===lyricOverrides[x.url])delete lyricOverrides[x.url];else x.lyrics=lyricOverrides[x.url]
  }
 });
 for(const b of blobs.values())URL.revokeObjectURL(b);
 if(oldKey){
  idx=songs.findIndex(x=>x.url===oldKey);
  if(idx<0){playSeq++;A.pause();A.removeAttribute('src');A.load();$('now').textContent='未播放';$('nowMeta').textContent='Zack 原创音乐';$('lyricPanel').style.display='none'}
  else $('now').textContent=songs[idx].title;
 }
 pendingPlayCount=pending?songs.findIndex(x=>x.url===pending):-1;
 sharedIdx=shared?songs.findIndex(x=>x.url===shared):-1;
 migrateFavs();
}
async function load(){
 if(busy||editLyricIdx>=0||$('publishBtn').disabled)return;
 busy=true;
 try{
  const r=await fetch('songs.json',{cache:'no-cache'});
  if(!r.ok)throw Error('歌单加载失败');
  const data=await r.json();
  if(!Array.isArray(data)||!data.every(x=>x&&typeof x.title==='string'&&typeof x.url==='string'&&x.url))throw Error('歌单格式有误');
  const sig=JSON.stringify(data);loadedAt=Date.now();loadFailed=false;
  if(sig!==songsSig){
   adoptSongs(data);songsSig=sig;
   if(!sharedHandled)handleSharedSong();
   render();loadGlobalCounts()
  }
 }catch{loadFailed=true;if(!songs.length)render()}
 finally{busy=false}
}
setInterval(()=>{if(!document.hidden)load()},120000);
document.addEventListener('visibilitychange',()=>{if(document.hidden)updateMediaSession();else if(Date.now()-loadedAt>60000)load()});
window.addEventListener('pagehide',()=>{endAdmin();updateMediaSession()});
window.addEventListener('scroll',()=>{$('backTop').hidden=scrollY<500},{passive:true});
function isLiked(i){return !!songs[i]&&favs.includes(songKey(songs[i]))}
function artClass(s){return 'art tone'+(cyrb53(s.url,5)%8)}
function thumb(s){return '<span aria-hidden="true" class="'+artClass(s)+'"></span>'}
function render(){
 const shown=visibleIndexes(),q=$('q').value.trim(),filtered=!!q||theme!==0,owner=isOwner();
 for(const t of ['all','fav','recent'])$('tab'+t[0].toUpperCase()+t.slice(1)).setAttribute('aria-pressed',tab===t);
 $('count').textContent=songs.length+' 首原创';
 $('totalBar').hidden=globalTotal==null;
 $('totalDigits').textContent=globalTotal==null?'':Number(globalTotal).toLocaleString('zh-CN');
 $('filters').hidden=tab!=='all';
 const chips=themes.map(([name],i)=>'<button aria-pressed="'+(theme===i)+'" onclick="setTheme('+i+')">'+name+'</button>').join('');
 if($('filters').innerHTML!==chips)$('filters').innerHTML=chips;
 $('listCount').textContent=shown.length+' 首';
 $('listTitle').textContent=filtered?'播放结果':tab==='fav'?'播放收藏':tab==='recent'?'播放最近':'播放全部';
 $('playList').disabled=!shown.length;
 $('clearFilters').hidden=!filtered;
 $('sortBtn').hidden=tab==='recent';
 $('sortBtn').innerHTML=icon('sort')+(sortMode==='plays'?'按播放量':'按最新上传');
 $('sortBtn').title=sortMode==='plays'?'切换到最新上传':'切换到播放量';
 featureIndex=sharedIdx>=0?sharedIdx:songs.reduce((best,s,i)=>best<0||String(s.date||'')>String(songs[best].date||'')?i:best,-1);
 const feat=songs[featureIndex];
 $('feature').hidden=!feat||tab!=='all'||filtered;
 if(feat){
  $('heroTitle').textContent=feat.title;
  $('heroLabel').textContent=sharedIdx>=0?'好友分享':'最新上传';
  $('heroMeta').textContent=[feat.style||'原创 AI 音乐',feat.date?.replaceAll('-','.')].filter(Boolean).join('  ·  ');
  $('heroShare').disabled=$('featuredPlay').disabled=false;
  $('featuredPlay').innerHTML=featureIndex===idx&&!A.paused?icon('pause')+'暂停播放':icon('play')+(sharedIdx>=0?'播放这首歌':'立即播放');
 }
 $('playingFav').disabled=!songs[idx];$('playingFav').setAttribute('aria-pressed',isLiked(idx));
 const current=songs[idx]||feat;
 if(current)$('spinCover').className=artClass(current);
 if(idx<0&&!A.src&&feat){$('now').textContent=feat.title;$('nowMeta').textContent='Zack · 未播放'}
 let empty='暂无歌曲';
 if(loadFailed&&!songs.length)empty='歌单加载失败 <button onclick="load()">重新加载</button>';
 else if(filtered)empty='没有匹配的歌曲，请换个关键词或清除筛选。';
 else if(tab==='fav')empty='点歌曲旁的爱心，把喜欢的作品收藏在本机。';
 else if(tab==='recent')empty='播放过的歌曲会显示在这里。';
 refreshManage();
 const badges=commentBadges(),titles=new Map();
 for(const s of songs)titles.set(s.title,(titles.get(s.title)||0)+1);
 const html=shown.length?shown.map((i,n)=>{
  const s=songs[i],playing=idx===i&&!A.paused,title=esc(s.title);
  const liked=isLiked(i),num=playCountOf(s),di=titles.get(s.title)>1?dupInfo(s):{total:1},known=globalKey(s) in globalCounts||s.playCount!=null;
  const kind=themes.slice(1).find(x=>x[1].test(s.title))?.[0];
  const detail=esc(s.style||kind||'原创 AI 音乐')+(di.total>1?' · 版本 '+di.ver:'');
  return `<div class="song${idx===i?' active':''}" id="songRow${i}">
   <button class="track${playing?' playing':''}" type="button" onclick="selectRow(${i})" aria-label="${playing?'暂停':'播放'}《${title}》">
   <span class="num">${playing?icon('playing'):String(n+1).padStart(2,'0')}</span>${thumb(s)}
   <span class="songInfo"><strong>${title}</strong><small>${detail}</small></span>
   <span class="date">${esc(s.date||'')}</span>
   <span class="plays" title="全站播放次数">${icon('play')}${known?num.toLocaleString('zh-CN'):'—'}</span>
   </button>
   <button class="fav" aria-label="收藏《${title}》" title="${liked?'取消收藏':'收藏'}" aria-pressed="${liked}" onclick="toggleFav(${i})">${icon('heart')}</button>
   <button class="notes" title="评论和打赏鼓励" aria-label="留言与鼓励《${title}》" onclick="openNotes(${i})">${icon('comment')}${badges(s)?'<b>'+badges(s)+'</b>':''}</button>
   <button aria-label="分享《${title}》" title="分享这首歌" onclick="shareSong(${i})">${icon('share')}</button>
  </div>`
 }).join(''):'<div class="empty">'+empty+'</div>';
 if(lastSearch!==html){
  const focused=document.activeElement,row=focused?.closest('.song'),pos=row?[...row.children].indexOf(focused):-1;
  const lp=$('lyricPanel');if(lp&&$('list').contains(lp))document.querySelector('main').appendChild(lp);
  $('list').innerHTML=html;lastSearch=html;
  if(pos>=0)$(row.id)?.children[pos]?.focus({preventScroll:true})
 }
 placeLyricPanel();
}
$('q').oninput=render;
function showPanel(id){$(id).scrollIntoView({behavior:'smooth',block:'center'})}
function showLyrics(){if($('lyricPanel').style.display==='none')return msg(idx<0?'请先播放歌曲':'这首歌暂时没有歌词');showPanel('lyricPanel')}
function locateCurrent(){
 if(!songs[idx])return scrollTo({top:0,behavior:'smooth'});
 if(!$('songRow'+idx))setTab('all');
 showPanel('songRow'+idx)
}
function msg(t){
 $('msg').textContent=t;$('toast').textContent=t;$('toast').hidden=!t;
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3200)
}
/* 收藏按歌曲唯一标识(url)区分，同名歌曲互不串扰；旧版按歌名存的收藏迁移到同名第一首 */
function migrateFavs(){if(!songs.length)return;let changed=false;const out=[];
 favs.forEach(f=>{if(songs.some(s=>songKey(s)===f)){if(!out.includes(f))out.push(f)}
  else{const m=songs.find(s=>s.title===f);changed=true;if(m&&!out.includes(songKey(m)))out.push(songKey(m))}});
 if(changed||out.length!==favs.length){favs=out;try{localStorage.setItem('favs',JSON.stringify(favs))}catch(e){}}}
function toggleFav(i){const s=songs[i];if(!s)return;const k=songKey(s);
 favs=favs.includes(k)?favs.filter(x=>x!==k):[...favs,k];
 try{localStorage.setItem('favs',JSON.stringify(favs))}catch{msg('无法保存到本机，收藏仅本次有效')}render()}

/* ===== 后台播放：Media Session（锁屏/车载蓝牙控制） ===== */
function artworkURI(){return new URL('icon-512.png',location.href).href}
let msReady=false,lastPosAt=0;
function updateMediaSession(){
 if(!('mediaSession' in navigator))return;
 try{
  const song=idx>=0?songs[idx]:null;
  if(song||A.src){
   navigator.mediaSession.metadata=new MediaMetadata({
    title:song?song.title:($('now').textContent||'原创 AI 音乐'),
    artist:'zack',album:'Zack原创音乐',
    artwork:[{src:artworkURI(song,idx),sizes:'512x512',type:'image/png'},
             {src:new URL('icon.svg',location.href).href,sizes:'512x512',type:'image/svg+xml'}]});
  }
  navigator.mediaSession.playbackState=A.paused?'paused':'playing';
  if(A.duration&&isFinite(A.duration)&&navigator.mediaSession.setPositionState){
   navigator.mediaSession.setPositionState({duration:A.duration,
    playbackRate:A.playbackRate||1,position:Math.min(A.currentTime,A.duration)});
  }
 }catch(e){}
 if(msReady)return;msReady=true;
 const ms=navigator.mediaSession,set=(a,fn)=>{try{ms.setActionHandler(a,fn)}catch(e){}};
 set('play',()=>{if(ctx&&ctx.state==='suspended')ctx.resume();A.play().catch(()=>{})});
 set('pause',()=>A.pause());
 set('previoustrack',()=>prev());
 set('nexttrack',()=>next());
 set('seekbackward',d=>{A.currentTime=Math.max(0,A.currentTime-((d&&d.seekOffset)||10))});
 set('seekforward',d=>{if(A.duration)A.currentTime=Math.min(A.duration,A.currentTime+((d&&d.seekOffset)||10))});
 set('seekto',d=>{if(d&&d.seekTime!=null)A.currentTime=d.seekTime});
 set('stop',()=>{A.pause();A.currentTime=0;updateMediaSession()});
}
async function assembleParts(song){
 if(!song.parts||song._blob)return song._blob;
 let t='';for(let p=0;p<song.parts;p++){const r=await fetch(song.url+String(p).padStart(2,'0'));if(!r.ok)throw Error('分片不可用');t+=await r.text()}
 const bin=atob(t.replace(/\s/g,''));const bytes=new Uint8Array(bin.length);
 for(let j=0;j<bin.length;j++)bytes[j]=bin.charCodeAt(j);
 song._blob=URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));
 return song._blob;
}
let lyricLines=[],lyricTimes=[],lyricIdx=-1,lyricPanelIdx=-1;
function placeLyricPanel(){
 const panel=$('lyricPanel');if(!panel)return;
 const i=lyricPanelIdx>=0?lyricPanelIdx:idx;
 const row=i>=0?$('songRow'+i):null;
 if(row){panel.classList.add('inlineLyrics');row.after(panel)}
 else{panel.classList.remove('inlineLyrics');const main=document.querySelector('main');if(main&&panel.parentNode!==main)main.appendChild(panel)}
}
function refreshLyricEditBtn(){const b=$('lyricEditBtn');if(b)b.style.display=(typeof isOwner==='function'&&isOwner())?'':'none'}
function setupLyrics(song){
 lyricPanelIdx=songs.indexOf(song);
 $('posterWrap').style.display='none';
 const panel=$('lyricPanel'),box=$('lyrics');
 refreshLyricEditBtn();
 if(!song.lyrics){lyricLines=[];lyricTimes=[];
  if(typeof isOwner==='function'&&isOwner()){panel.style.display='block';$('lyricTitle').textContent='歌词 · '+song.title;box.innerHTML='<div class="empty">暂无歌词，站主点「修改歌词」添加</div>'}
  else panel.style.display='none';placeLyricPanel();return}
 panel.style.display='block';$('lyricTitle').textContent='歌词 · '+song.title;
 lyricLines=[];lyricTimes=[];
 song.lyrics.split(/\n+/).map(x=>x.trim()).filter(Boolean).forEach(line=>{
  const m=line.match(/\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)/);
  if(m){lyricTimes.push(+m[1]*60+ +m[2]);lyricLines.push(m[3])}
  else{lyricTimes.push(null);lyricLines.push(line)}});
 lyricIdx=-1;
 box.innerHTML=lyricLines.map((l,i)=>'<div class="lyric-line" id="ll'+i+'" onclick="pickLyric('+i+')">'+[...l].map(c=>'<span class="ch">'+c.replace(/</g,'&lt;')+'</span>').join('')+'</div>').join('');
 selectedLyric=lyricLines[0]||'';
 placeLyricPanel();
}
function syncLyrics(){
 if(!lyricLines.length||!A.duration)return;
 let cur=0;
 if(lyricTimes.some(t=>t!==null)){for(let i=0;i<lyricTimes.length;i++)if(lyricTimes[i]!==null&&A.currentTime>=lyricTimes[i])cur=i}
 else cur=Math.min(lyricLines.length-1,Math.floor(A.currentTime/A.duration*lyricLines.length));
 const changed=cur!==lyricIdx;lyricIdx=cur;
 if(changed){lyricLines.forEach((_,i)=>{const el=$('ll'+i);if(el)el.classList.toggle('on',i===cur)});
  const el=$('ll'+cur),box=$('lyrics');if(el)box.scrollTop=el.offsetTop-(box.clientHeight-el.offsetHeight)/2}
 /* 逐字高亮：按本句时间区间进度点亮已唱的字 */
 const el=$('ll'+cur);if(!el)return;
 let start=lyricTimes[cur],end=null;
 for(let i=cur+1;i<lyricTimes.length;i++)if(lyricTimes[i]!==null){end=lyricTimes[i];break}
 if(start===null){start=A.duration*cur/lyricLines.length;end=A.duration*(cur+1)/lyricLines.length}
 if(end===null)end=A.duration;
 const chars=el.querySelectorAll('.ch');
 const prog=end>start?Math.min(1,Math.max(0,(A.currentTime-start)/(end-start))):0;
 const lit=Math.floor(prog*chars.length);
 chars.forEach((c,i)=>c.classList.toggle('sung',i<lit));
}
// 播放时按稳定的曲目标识保存队列。计数更新、搜索与排序不会改变正在播放的顺序。
function freezeQueue(order){
 queueKeys=order.map(i=>songKey(songs[i]))
}
function activeQueue(){
 const byKey=new Map(songs.map((s,i)=>[songKey(s),i]));
 return queueKeys.map(k=>byKey.get(k)).filter(i=>i!=null)
}
function playAll(){
 const order=visibleIndexes();if(!order.length)return msg('没有可播放的歌曲');
 freezeQueue(order);play(order[0])
}
function selectRow(i){
 if(!songs[i])return;
 const order=visibleIndexes();freezeQueue(order.includes(i)?order:[i]);
 if(idx===i&&A.src)toggle();else play(i)
}
function playFeature(){
 if(featureIndex<0)return;
 freezeQueue(sortedIdx());
 if(idx===featureIndex&&A.src)toggle();else play(featureIndex)
}
function toggle(){
 if(!A.src){if(idx>=0)return play(idx);if(!$('feature').hidden)return playFeature();return playAll()}
 if(!A.paused){A.pause();return}
 if(ctx&&ctx.state==='suspended')ctx.resume();
 A.play().catch(()=>msg('无法播放，请检查网络或切换歌曲'))
}
function step(direction){
 let order=activeQueue(),p=order.indexOf(idx);
 if(p<0){order=visibleIndexes();freezeQueue(order);if(!order.length)return msg('没有可播放的歌曲');return play(order[direction===1?0:order.length-1])}
 const n=order.length;
 if(direction===1&&mode==='shuffle'&&n>1)direction=1+Math.floor(Math.random()*(n-1));
 play(order[(p+direction+n)%n])
}
function next(){step(1)}
function prev(){step(-1)}
async function play(i,count=true,offset=0,autostart=true){
 const song=songs[i];if(!song)return;
 const mySeq=++playSeq;A.pause();A.removeAttribute('src');A.load();
 idx=i;pendingPlayCount=-1;
 try{history.replaceState(null,'',songShareUrl(i))}catch{}
 if(curPreset!=='原声'||curAmb!=='无')initAudio();
 $('now').textContent=song.title;$('nowMeta').textContent=(song.style||'原创 AI 音乐')+' · '+modeName();
 $('cur').textContent=$('dur').textContent='0:00';$('seek').value=0;
 if(editLyricIdx<0)setupLyrics(song);
 render();renderComments();
 try{
  const url=song.parts?await assembleParts(song):encodeURI(quality==='std'&&song.urlStd?song.urlStd:song.url);
  if(mySeq!==playSeq)return;
  pendingPlayCount=count?idx:-1;
  A.src=url;if(offset)A.currentTime=offset;updateMediaSession();
  if(autostart)await A.play()
 }catch(e){
  if(mySeq===playSeq&&e.name!=='AbortError')msg(e.name==='NotAllowedError'?'请再按一次播放':'歌曲加载失败，请检查网络后重试')
 }
}
function syncMode(){
 const btn=$('modeBtn');
 btn.innerHTML=icon(mode);btn.title=modeName();btn.setAttribute('aria-label','播放模式，'+modeName());
 if(songs[idx])$('nowMeta').textContent=(songs[idx].style||'原创 AI 音乐')+' · '+modeName()
}
const MODES=[['seq','顺序播放'],['shuffle','随机播放'],['loop','单曲循环']];
if(!MODES.some(m=>m[0]===mode))mode='seq';
function modeName(){return MODES.find(m=>m[0]===mode)[1]}
function cycleMode(){mode=MODES[(MODES.findIndex(m=>m[0]===mode)+1)%MODES.length][0];localStorage.setItem('mode',mode);syncMode();msg(modeName())}
syncMode();
function playbackState(){
 const label=A.paused?'播放':'暂停';
 $('pp').innerHTML=icon(A.paused?'play':'pause');$('pp').title=label;$('pp').setAttribute('aria-label',label);
 render();updateMediaSession()
}
A.onplay=()=>{requestAnimationFrame(karaokeLoop);playbackState()};
A.onpause=playbackState;
A.onloadedmetadata=()=>{updateMediaSession();$('dur').textContent=fmt(A.duration)};
A.onerror=()=>{if(A.src){pendingPlayCount=-1;msg('音频加载失败，可选择其他歌曲或稍后重试')}};
A.onplaying=()=>{
 if(pendingPlayCount>=0&&pendingPlayCount===idx){pendingPlayCount=-1;remember(songs[idx]);bumpPlay(idx)}
};
A.onended=()=>{
 updateMediaSession();
 if(idx<0)return;
 if(mode==='loop'){pendingPlayCount=idx;A.currentTime=0;A.play().catch(()=>msg('请点击播放'))}
 else next()
};
A.ontimeupdate=()=>{
 if(Date.now()-lastPosAt>5000){lastPosAt=Date.now();updateMediaSession()}
 syncLyrics();$('cur').textContent=fmt(A.currentTime);
 if(A.duration){$('seek').value=A.currentTime/A.duration*100;$('dur').textContent=fmt(A.duration)}
};
$('seek').oninput=e=>{if(A.duration)A.currentTime=e.target.value/100*A.duration};
function songShareUrl(i){
 const url=new URL(location.pathname,location.origin);
 if(songs[i])url.searchParams.set('id',trackId(songs[i]));
 return url.href
}
function handleSharedSong(){
 sharedHandled=true;
 const q=new URLSearchParams(location.search),id=q.get('id'),name=q.get('song');
 if(!id&&!name)return;
 if(id)sharedIdx=songs.findIndex(s=>trackId(s)===id);
 else{
  const v=Math.max(1,parseInt(q.get('v'),10)||1);
  sharedIdx=songs.map((s,i)=>s.title===name||s.aliases?.includes(name)?i:-1).filter(i=>i>=0)[v-1]??-1;
 }
 if(sharedIdx<0){msg('这首作品暂未找到，请搜索歌名');return}
 document.title='《'+songs[sharedIdx].title+'》· Zack原创音乐'
}
let shareTarget={title:'Zack原创音乐',text:'Zack原创音乐，点开即听',url:location.href.split('?')[0],song:-1};
let sharePosterBlob=null;
function openShareSheet(t){shareTarget=t;$('shareTitle').textContent=t.title;$('shareUrl').textContent=t.url;
 $('shareGuide').style.display='none';$('sharePosterImg').style.display='none';$('sharePosterBtns').style.display='none';
 $('shareSheet').classList.add('open')}
function closeShareSheet(){$('shareSheet').classList.remove('open')}
function shareSong(i){const s=songs[i];if(!s)return;
 openShareSheet({title:'《'+s.title+'》',text:'《'+s.title+'》· Zack原创音乐，点开即听',url:songShareUrl(i),song:i})}
function isWeChat(){return /MicroMessenger/i.test(navigator.userAgent)}
function showShareGuide(html){const g=$('shareGuide');g.innerHTML=html;g.style.display='block'}
async function copyText(t){try{await navigator.clipboard.writeText(t);return true}catch(e){
 const ta=document.createElement('textarea');ta.value=t;document.body.appendChild(ta);ta.select();
 let ok=false;try{ok=document.execCommand('copy')}catch(_){}ta.remove();return ok}}
async function copyShareLink(){const ok=await copyText(shareTarget.text+' '+shareTarget.url);
 showShareGuide(ok?'✅ <b>链接已复制</b>，粘贴到微信、微博、QQ、抖音、小红书等任意平台即可，朋友点开免登录播放。':'请长按上方链接手动复制。')}
async function shareToWeChat(){const ok=await copyText(shareTarget.text+' '+shareTarget.url);
 showShareGuide((ok?'✅ <b>链接已复制</b><br>':'')+(isWeChat()
 ?'你正在微信里打开：点右上角 <b>···</b> → <b>发送给朋友</b>，选好友或群聊即可；也可以把已复制的链接粘贴到聊天框发送。'
 :'打开微信 → 选好友或群聊 → <b>粘贴发送</b>，朋友点开即听，免登录。'))}
async function shareViaSystem(){
 if(navigator.share){try{await navigator.share({title:shareTarget.title,text:shareTarget.text,url:shareTarget.url});closeShareSheet();return}catch(e){if(e&&e.name==='AbortError')return}}
 const ok=await copyText(shareTarget.text+' '+shareTarget.url);
 showShareGuide((ok?'✅ <b>链接已复制</b><br>':'')+'当前浏览器不支持系统分享菜单，已复制链接，粘贴到微博、QQ、抖音、小红书等 App 即可。在手机 Safari / Chrome 打开时，点这里会弹出系统分享菜单，可选已安装的社交 App。')}
async function shareToMoments(){
 const ok=await copyText(shareTarget.text+'\n'+shareTarget.url);
 makeSharePoster();
 showShareGuide((ok?'✅ <b>朋友圈文案+链接已复制</b><br>':'')+(isWeChat()
  ?'你正在微信里打开：点右上角 <b>···</b> → <b>分享到朋友圈</b> 可直接转发链接；想配海报图，先保存下方海报，再到朋友圈发图并粘贴文案。'
  :'1️⃣ 保存下方海报图片<br>2️⃣ 打开微信朋友圈 → 发表图片选海报<br>3️⃣ <b>粘贴</b>已复制的文案和链接 → 发表<br>朋友点链接免登录播放。')+
  '<br><span style="color:#999">说明：微信不允许网页直接替你发朋友圈（无网页接口），所以用「海报+文案链接」或微信内 ··· 菜单转发，这是最稳妥的方式。</span>')}
function makeSharePoster(){
 const cv=document.createElement('canvas');cv.width=1080;cv.height=1350;const x=cv.getContext('2d');
 const g=x.createLinearGradient(0,0,1080,1350);
 g.addColorStop(0,'#b76e79');g.addColorStop(.35,'#c3a86d');g.addColorStop(.65,'#8fa58c');g.addColorStop(1,'#8b7fa8');
 x.fillStyle=g;x.fillRect(0,0,1080,1350);
 x.fillStyle='#ffffff22';x.beginPath();x.arc(900,200,320,0,7);x.fill();x.beginPath();x.arc(120,1180,280,0,7);x.fill();
 x.fillStyle='#fff';x.textAlign='center';x.font='130px sans-serif';x.fillText('♪',540,330);
 x.font='bold 76px "PingFang SC",sans-serif';
 const title=shareTarget.song>=0?'《'+songs[shareTarget.song].title+'》':'Zack原创音乐';
 const words=[...title];let rows=[],row='';
 words.forEach(ch=>{if(x.measureText(row+ch).width>880){rows.push(row);row=ch}else row+=ch});if(row)rows.push(row);
 rows.forEach((r,i)=>x.fillText(r,540,560+i*120));
 const y=560+rows.length*120+30;
 x.strokeStyle='#fff';x.lineWidth=5;x.setLineDash([26,16]);x.beginPath();x.moveTo(340,y);x.lineTo(740,y);x.stroke();x.setLineDash([]);
 x.font='46px "PingFang SC",sans-serif';x.fillText('Zack原创音乐 · 点开即听',540,y+120);
 x.font='34px sans-serif';x.fillStyle='#ffffffdd';
 x.fillText('liuzk2999-bit.github.io',540,1220);x.fillText('免登录 · 微信 / 朋友圈可分享',540,1285);
 cv.toBlob(b=>{sharePosterBlob=b;const img=$('sharePosterImg');img.src=URL.createObjectURL(b);
  img.style.display='block';$('sharePosterBtns').style.display='block'},'image/png')}
async function shareSharePoster(){if(!sharePosterBlob)return;
 const f=new File([sharePosterBlob],'Zack原创音乐海报.png',{type:'image/png'});
 if(navigator.canShare&&navigator.canShare({files:[f]}))
  navigator.share({files:[f],title:shareTarget.title,text:shareTarget.text+' '+shareTarget.url}).catch(()=>{});
 else downloadSharePoster()}
function downloadSharePoster(){if(!sharePosterBlob)return;
 const a=document.createElement('a');a.href=URL.createObjectURL(sharePosterBlob);
 a.download='Zack原创音乐海报.png';a.click();
 showShareGuide('✅ <b>海报已保存</b>（如未自动保存，长按海报图片保存）。到朋友圈发图，再粘贴文案和链接即可。')}
function shareSite(){openShareSheet({title:'Zack原创音乐',
 text:'Zack原创音乐 · '+songs.length+' 首原创，点开即听',url:location.href.split('?')[0],song:-1})}
function localPlay(i){const it=(typeof i==='number'&&upQueue[i])?upQueue[i]:(upQueue.find(x=>x.checked)||upQueue[0]);
 if(!it)return msg('先选择音频文件或文件夹');
 playSeq++;idx=-1;pendingPlayCount=-1;$('lyricPanel').style.display='none';lyricLines=[];$('nowMeta').textContent='本机试听';A.src=URL.createObjectURL(it.file);$('now').textContent='本地试听：'+it.title;updateMediaSession();A.play().catch(()=>msg('请点播放按钮开始播放'))}
/* ===== 音效：16 预设 + 环境音 + 均衡器 + 混响 ===== */
const PRESETS={'原声':[0,0,0,0,0],'重低音':[9,5,0,-1,0],'人声增强':[-2,1,5,4,1],'明亮通透':[0,0,2,5,7],
'流行':[4,2,-1,3,4],'摇滚':[6,3,-2,3,6],'爵士':[4,3,1,2,3],'古典':[3,2,0,2,4],
'录音棚':[2,1,1,2,2],'演唱会':[5,3,0,3,5],'空灵梦幻':[2,0,1,4,6],'黑胶复古':[5,4,0,-3,-6],
'夜店派对':[10,6,-1,2,5],'影院':[7,4,0,2,4],'轻柔舒缓':[3,2,0,-2,-3],'车载':[6,4,2,2,3]};
const AMBIENTS=['无','雨声','海浪','篝火','森林鸟鸣','夏夜虫鸣','山间风声','咖啡馆','黑胶噪点'];
let ctx,filters,wet,ambGain,ambNodes=[],dryGain,fxGain,eqFlat=true,reverbAmt=0,curPreset=(localStorage.getItem('presetV2')?localStorage.getItem('preset'):'原声')||'原声',curAmb='无';
function initAudio(){if(ctx){ctx.resume();return}
 try{ctx=new(window.AudioContext||window.webkitAudioContext)();
 const src=ctx.createMediaElementSource(A);
 dryGain=ctx.createGain();fxGain=ctx.createGain();
 const limiter=ctx.createDynamicsCompressor();
 limiter.threshold.value=-3;limiter.knee.value=0;limiter.ratio.value=20;
 limiter.attack.value=.002;limiter.release.value=.2;
 src.connect(dryGain);dryGain.connect(ctx.destination);
 filters=[100,400,1000,4000,10000].map(f=>{const b=ctx.createBiquadFilter();
  b.type='peaking';b.frequency.value=f;b.Q.value=.9;return b});
 src.connect(filters[0]);for(let i=0;i<4;i++)filters[i].connect(filters[i+1]);
 const makeup=ctx.createGain();makeup.gain.value=.85;
 filters[4].connect(makeup);makeup.connect(limiter);limiter.connect(fxGain);
 fxGain.connect(ctx.destination);
 const conv=ctx.createConvolver();const len=ctx.sampleRate*2.2;
 const buf=ctx.createBuffer(2,len,ctx.sampleRate);
 for(let c=0;c<2;c++){const d=buf.getChannelData(c);
  for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,2.5)}
 conv.buffer=buf;wet=ctx.createGain();wet.gain.value=0;
 filters[4].connect(conv);conv.connect(wet);wet.connect(ctx.destination);
 ambGain=ctx.createGain();ambGain.gain.value=.35;ambGain.connect(ctx.destination);
 applyPreset(curPreset)}catch(e){}}
function updateRouting(){if(!ctx)return;
 const pure=eqFlat&&reverbAmt===0;
 dryGain.gain.value=pure?1:0;fxGain.gain.value=pure?0:1;if(wet)wet.gain.value=pure?0:reverbAmt*.5}
function applyPreset(name){curPreset=name;localStorage.setItem('preset',name);localStorage.setItem('presetV2','1');
 document.querySelectorAll('#presets .chip').forEach(c=>c.classList.toggle('on',c.textContent===name));
 $('fxNow').textContent=name+(curAmb!=='无'?' + '+curAmb:'')+((name!=='原声'||curAmb!=='无')?'（后台/锁屏播放建议切回原声）':'');
 const g=PRESETS[name]||PRESETS['原声'];
 eqFlat=g.every(v=>v===0);if(filters)g.forEach((v,i)=>filters[i].gain.value=v*.7);
 document.querySelectorAll('#eqSliders input').forEach((s,i)=>s.value=g[i]);updateRouting()}
function noiseBuffer(){const len=ctx.sampleRate*3;const buf=ctx.createBuffer(1,len,ctx.sampleRate);
 const d=buf.getChannelData(0);let last=0;
 for(let i=0;i<len;i++){const w=Math.random()*2-1;last=(last+.02*w)/1.02;d[i]=last*3.2}return buf}
function setAmbient(name){curAmb=name;
 document.querySelectorAll('#ambients .chip').forEach(c=>c.classList.toggle('on',c.textContent===name));
 $('fxNow').textContent=curPreset+(name!=='无'?' + '+name:'');
 ambNodes.forEach(n=>{try{n.stop()}catch(e){}});ambNodes=[];
 if(name==='无'||!ctx)return;
 const src=ctx.createBufferSource();src.buffer=noiseBuffer();src.loop=true;
 const f=ctx.createBiquadFilter();const g=ctx.createGain();
 const conf={'雨声':['bandpass',1800,.5],'海浪':['lowpass',500,.8],'篝火':['lowpass',900,.35],
 '森林鸟鸣':['highpass',2500,.12],'夏夜虫鸣':['bandpass',4500,.1],'山间风声':['bandpass',400,.6],
 '咖啡馆':['bandpass',900,.25],'黑胶噪点':['highpass',3000,.15]}[name];
 f.type=conf[0];f.frequency.value=conf[1];g.gain.value=conf[2];
 src.connect(f);f.connect(g);g.connect(ambGain);src.start();ambNodes=[src];
 if(name==='海浪'||name==='山间风声'){const lfo=ctx.createOscillator(),lg=ctx.createGain();
  lfo.frequency.value=.08;lg.gain.value=conf[2]*.6;lfo.connect(lg);lg.connect(g.gain);lfo.start();ambNodes.push(lfo)}}
$('presets').innerHTML=Object.keys(PRESETS).map(n=>`<span class="chip" onclick="initAudio();applyPreset('${n}')">${n}</span>`).join('');
$('ambients').innerHTML=AMBIENTS.map(n=>`<span class="chip ${n==='无'?'on':''}" onclick="initAudio();setAmbient('${n}')">${n}</span>`).join('');
$('eqSliders').innerHTML=['低频','中低','中频','中高','高频'].map((n,i)=>
 `<div class="eqrow"><span>${n}</span><input type="range" min="-12" max="12" value="0" oninput="initAudio();if(filters)filters[${i}].gain.value=this.value*.7;eqFlat=[...document.querySelectorAll('#eqSliders input')].every(x=>+x.value===0);updateRouting()"></div>`).join('');
$('ambVol').oninput=e=>{if(ambGain)ambGain.gain.value=e.target.value/100};
$('reverb').oninput=e=>{initAudio();reverbAmt=e.target.value/100;updateRouting()};
$('speed').oninput=e=>{A.preservesPitch=true;A.playbackRate=e.target.value/100;$('speedV').textContent=(e.target.value/100).toFixed(1)+'x'};
applyPreset(curPreset);
function openSheet(){$('sheet').classList.add('open')}
function closeSheet(){$('sheet').classList.remove('open')}
/* ===== 站主歌词在线修改器 ===== */
// 站主凭据仅保留在当前页面，退出、隐藏管理区或离开页面时清除。
let sessionToken='',adminGeneration=0;
const ownerToken=()=>sessionToken;
const isOwner=()=>!!sessionToken;
function endAdmin(){
 sessionToken='';adminGeneration++;renderCollabOwner();$('token').value='';closeLyricEditor();
 $('adminStatus').textContent='凭据仅用于本页，退出管理后清除。';
 $('manageBox').close();$('unlock').hidden=false;$('token').hidden=false;$('lock').hidden=true;
 renderComments();refreshLyricEditBtn();render()
}
async function unlockAdmin(){
 const token=$('token').value.trim();$('token').value='';
 if(!token)return msg('请输入站主令牌');
 if(!liveSite)return msg('预览模式不连接站主管理');
 const generation=++adminGeneration;
 $('adminStatus').textContent='正在核验仓库权限…';
 try{
  const r=await fetch('https://api.github.com/repos/'+OWNER+'/'+REPO,{headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error'});
  if(!r.ok||!(await r.json()).permissions?.push)throw Error();
  if(generation!==adminGeneration)return;
  sessionToken=token;renderCollabOwner();$('unlock').hidden=true;$('token').hidden=true;$('lock').hidden=false;
  $('adminStatus').textContent='已进入管理模式，写入时仍需仓库内容权限。';
  render();renderComments();refreshLyricEditBtn()
 }catch{if(generation===adminGeneration)$('adminStatus').textContent='无法确认写入权限，请检查网络和仓库授权。'}
}
function toggleUpload(){
 const box=$('uploadPanel'),open=box.style.display==='none';
 box.style.display=open?'block':'none';$('ownerBtn').setAttribute('aria-expanded',open);
 if(open)showPanel('uploadPanel');else endAdmin()
}
function manageSong(i){
 if(!isOwner()||!songs[i])return;
 const key=songKey(songs[i]);
 $('manageName').textContent=songs[i].title;
 [renameSong,openLyricEditor,deleteSong].forEach((fn,j)=>{
  $('op'+j).onclick=()=>{const k=songs.findIndex(s=>songKey(s)===key);$('manageBox').close();if(k>=0&&isOwner())fn(k)}
 });
 $('manageBox').showModal()
}
async function renameSong(i){
 const s=songs[i],token=ownerToken();if(!token||!s)return;
 const title=prompt('修改歌曲名称',s.title)?.trim();if(!title||title===s.title)return;
 try{
  const j=await gh('songs.json',token,'GET');
  const cur=JSON.parse(decodeURIComponent(escape(atob(j.content.replace(/\s/g,'')))));
  const item=cur.find(x=>x.url===s.url);
  if(!item)throw Error('歌单里找不到这首歌');
  item.aliases=[...new Set([...(item.aliases||[]),item.title])];item.title=title;
  await gh('songs.json',token,'PUT',{message:'Rename song to '+title,sha:j.sha,content:btoa(unescape(encodeURIComponent(JSON.stringify(cur,null,2))))});
  const track=songs.find(x=>x.url===s.url);if(track)Object.assign(track,{title,aliases:item.aliases});
  if(songs[idx]?.url===s.url)$('now').textContent=title;
  render();msg('歌名已更新')
 }catch(e){msg('未能保存新名称，原歌名已保留。'+e.message)}
}
let editLyricIdx=-1;
function openLyricEditor(i){
 if(typeof isOwner==='function'&&!isOwner()){msg('只有站主填令牌后才能修改歌词');return}
 if(i<0||!songs[i]){msg('先播放一首歌，再修改它的歌词');return}
 editLyricIdx=i;lyricPanelIdx=i;placeLyricPanel();
 $('lyricPanel').style.display='block';
 $('lyricTitle').textContent='歌词 · '+songs[i].title;
 $('lyricText').value=songs[i].lyrics||'';
 $('lyricMsg').textContent='正在修改《'+songs[i].title+'》的歌词';
 $('lyricEditor').style.display='block';
 $('lyricEditor').scrollIntoView({behavior:'smooth',block:'center'});
}
function closeLyricEditor(){
 $('lyricEditor').style.display='none';editLyricIdx=-1;
 if(songs[idx])setupLyrics(songs[idx]);else $('lyricPanel').style.display='none'
}
async function saveLyrics(){
 const i=editLyricIdx>=0?editLyricIdx:idx;
 if(i<0||!songs[i]){$('lyricMsg').textContent='先播放一首歌';return}
 const token=ownerToken();
 if(!token){$('lyricMsg').textContent='需要站主令牌才能保存同步，访客无编辑权限';return}
 const lyrics=$('lyricText').value.replace(/\r\n/g,'\n').trim();
 $('lyricMsg').textContent='正在同步歌词到网站…';
 try{
  const j=await gh('songs.json',token,'GET');
  const cur=JSON.parse(decodeURIComponent(escape(atob(j.content.replace(/\n/g,'')))));
  const item=cur.find(x=>x.url===songs[i].url);
  if(!item)throw new Error('歌单里找不到这首歌');
  item.lyrics=lyrics;
  await gh('songs.json',token,'PUT',{message:'Update lyrics: '+songs[i].title,sha:j.sha,
   content:btoa(unescape(encodeURIComponent(JSON.stringify(cur,null,2))))});
  songs[i].lyrics=lyrics;lyricOverrides[songs[i].url]=lyrics;
  if(idx===i)setupLyrics(songs[i]);render();
  $('lyricMsg').textContent='✅ 歌词已保存同步，准确歌词立即显示；约1分钟后所有人刷新可见';
  refreshLyricEditBtn();renderComments();
  setTimeout(()=>{if(editLyricIdx===i)closeLyricEditor()},1600);
 }catch(e){$('lyricMsg').textContent='保存失败：'+e.message+'（令牌无效或无权限，访客不能修改）'}
}
/* ===== 站主删除歌曲 ===== */
async function deleteSong(i){
 const s=songs[i];if(!s)return;
 const token=ownerToken();
 if(!token){msg('删除需要站主令牌：请先进入管理模式');return}
 const di=dupInfo(s);
 const label='《'+s.title+'》'+(di.kind==='dupfile'?'（⚠️ 重复文件，与版本'+di.dupVer+'相同）':di.kind==='version'?'（版本 '+di.ver+'）':'')+(s.size?' · '+fmtSize(s.size):'');
 if(!confirm('确定删除 '+label+' 吗？\n将删除歌单记录和音频文件，不可恢复。'))return;
 msg('正在删除 '+label+' …');
 try{
  const j=await gh('songs.json',token,'GET');
  const cur=JSON.parse(decodeURIComponent(escape(atob(j.content.replace(/\n/g,'')))));
  const next=cur.filter(x=>x.url!==s.url);
  if(next.length===cur.length)throw new Error('歌单里找不到这首歌');
  await gh('songs.json',token,'PUT',{message:'Delete song '+s.title,sha:j.sha,
   content:btoa(unescape(encodeURIComponent(JSON.stringify(next,null,2))))});
  /* 删除音频文件（直链或分片） */
  const files=s.parts?Array.from({length:s.parts},(_,p)=>s.url+String(p).padStart(2,'0')):[s.url];
  let fileFail=0;
  for(const fp of files){
   try{const enc=fp.split('/').map(encodeURIComponent).join('/');
    const meta=await gh(enc,token,'GET');
    await gh(enc,token,'DELETE',{message:'Delete song file '+s.title,sha:meta.sha});
   }catch(e){fileFail++}}
  adoptSongs(songs.filter(x=>x.url!==s.url));render();
  msg('已删除 '+label+(fileFail?'（歌单已删，'+fileFail+' 个文件删除失败，请在仓库核对）':'，歌单与文件已删除')+'，约1分钟后所有人刷新可见');
  [5000,20000,50000].forEach(t=>setTimeout(load,t));
 }catch(e){msg('删除失败：'+e.message+'（令牌无效或无权限）')}
}
/* ===== 站主批量发布 ===== */
const b64=buf=>{let s='';const b=new Uint8Array(buf);
 for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s)};
async function gh(path,token,method,body){
 if(!liveSite||!token||token!==ownerToken())throw Error('管理模式已退出');
 const r=await fetch('https://api.github.com/repos/'+OWNER+'/'+REPO+'/contents/'+path,
 {method,redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'},
  body:body?JSON.stringify(body):undefined});
 if(!r.ok)throw new Error('GitHub '+r.status);return r.json()}
/* ===== 站主上传：自动识别音频 / 匹配查重 / 队列发布（本地播放器式） ===== */
const AUDIO_EXTS=new Set(['mp3','wav','m4a','m4b','flac','ogg','oga','opus','aac','wma','aiff','aif','ape','amr','caf','mp4']);
const NON_AUDIO_EXTS=new Set(['m3u','m3u8','pls','cue','log','jpg','jpeg','png','gif','webp','txt','lrc','pdf','zip','rar','7z','ds_store']);
let upQueue=[],scanSeq=0;
const extOf=n=>{const m=String(n).toLowerCase().match(/\.([a-z0-9]+)$/);return m?m[1]:''};
function isAudioFile(f){const e=extOf(f.name);if(NON_AUDIO_EXTS.has(e))return false;
 return AUDIO_EXTS.has(e)||(f.type&&f.type.indexOf('audio/')===0)}
function classifyQueueItem(it){
 const byHash=it.hash?songs.find(x=>x.hash&&x.hash===it.hash):null;
 if(byHash)return{kind:'dup',label:'⚠️ 重复文件',note:'与已上线《'+byHash.title+'》文件完全相同'};
 const batchDup=it.hash?upQueue.find(x=>x!==it&&x.hash===it.hash&&upQueue.indexOf(x)<upQueue.indexOf(it)):null;
 if(batchDup)return{kind:'dup',label:'⚠️ 本批重复',note:'与本批《'+batchDup.title+'》文件完全相同'};
 const sameTitle=songs.filter(x=>x.title===it.title);
 if(sameTitle.length)return{kind:'ver',label:'同名新版本',note:'站内已有 '+sameTitle.length+' 首同名（'+sameTitle.map(x=>fmtSize(+x.size)).join(' / ')+'），本文件 '+fmtSize(it.file.size)+'，判为不同歌曲'};
 return{kind:'new',label:'✨ 新歌',note:'站内未匹配到相同文件'};
}
function renderQueue(){
 const q=$('fileQueue'),tools=$('queueTools');
 tools.style.display=upQueue.length?'flex':'none';
 q.innerHTML=upQueue.map((it,i)=>{
  const badge=it.state==='done'?'<span class="qbadge done">✅ 已发布</span>'
   :it.state==='fail'?'<span class="qbadge fail">❌ 失败</span>'
   :it.state==='up'?'<span class="qbadge scan">⬆️ 上传中</span>'
   :!it.hash?'<span class="qbadge scan">🔍 识别中</span>'
   :'<span class="qbadge '+(it.kind==='dup'?'dup':it.kind==='ver'?'ver':'')+'">'+esc(it.label)+'</span>';
  const meta=[it.ext?it.ext.toUpperCase():'音频',fmtSize(it.file.size),it.dur?fmt(it.dur):'',it.path||it.file.name,it.note||''].filter(Boolean).join(' · ');
  return '<div class="qrow'+(it.checked?'':' off')+'" id="qrow'+i+'">'
   +'<input type="checkbox" '+(it.checked?'checked':'')+' onchange="queueToggle('+i+',this.checked)" aria-label="选择">'
   +'<button class="qplay" onclick="localPlay('+i+')" aria-label="试听">▶</button>'
   +'<div class="qmain"><input class="qtitle" value="'+esc(it.title)+'" onchange="queueRename('+i+',this.value)" aria-label="歌名">'
   +'<div class="qmeta">'+esc(meta)+'</div></div>'+badge+'</div>'}).join('');
 const n=k=>upQueue.filter(x=>x.kind===k&&x.state!=='done').length;
 const sel=upQueue.filter(x=>x.checked&&x.state!=='done').length;
 if(upQueue.length)$('scanSummary').innerHTML='已识别 <b>'+upQueue.length+'</b> 首音频 · ✨新歌 '+n('new')+' · 同名新版本 '+n('ver')+' · ⚠️重复 '+n('dup')+' · 已勾选 <b>'+sel+'</b> 首';
}
function queueToggle(i,on){upQueue[i].checked=on;renderQueue()}
function queueRename(i,v){const it=upQueue[i];it.title=v.trim()||it.title;
 if(it.hash&&it.state!=='done'){const c=classifyQueueItem(it);it.kind=c.kind;it.label=c.label;it.note=c.note;
  if(c.kind==='dup')it.checked=false}renderQueue()}
function queueSelect(mode){upQueue.forEach(it=>{if(it.state!=='done')it.checked=mode==='all'?true:(it.kind==='new'||it.kind==='ver')});renderQueue()}
function queueClear(){upQueue=[];$('scanSummary').textContent='';renderQueue()}
async function hashFile(f){try{const buf=await f.arrayBuffer();
 return[...new Uint8Array(await crypto.subtle.digest('SHA-256',buf))].map(x=>x.toString(16).padStart(2,'0')).join('')}catch(e){return''}}
function probeDuration(it){return new Promise(res=>{const a=document.createElement('audio');
 const url=URL.createObjectURL(it.file);let done=false;
 const fin=v=>{if(done)return;done=true;URL.revokeObjectURL(url);res(v)};
 a.preload='metadata';a.onloadedmetadata=()=>fin(isFinite(a.duration)?a.duration:0);
 a.onerror=()=>fin(0);setTimeout(()=>fin(0),4000);a.src=url})}
function cleanSongTitle(t){t=String(t||'').replace(/^(Untitled|untitled)/,'').replace(/[《》「」『』【】]/g,'');
 t=t.replace(/\(Remastered\)/gi,'重制版').replace(/\(Male Vocal[^)]*\)/gi,'男声版').replace(/Rock Bloom/gi,'摇滚版').replace(/\bpop\b/gi,'流行版');
 t=t.replace(/[（(][^）)]*[）)]/g,'').replace(/[A-Za-z0-9]+/g,'').replace(/[\s，。、；：·—\-_!！?？…/\\|]+/g,'');
 return t.trim()||'未命名'}
async function scanFiles(fileList){
 const all=[...fileList];if(!all.length)return;
 const audio=all.filter(isAudioFile),skipped=all.length-audio.length;
 audio.sort((a,b)=>String(a.webkitRelativePath||a.name).localeCompare(String(b.webkitRelativePath||b.name),'zh',{numeric:true}));
 const seq=++scanSeq;
 const items=audio.map(f=>({file:f,ext:extOf(f.name),path:f.webkitRelativePath||'',
  title:cleanSongTitle(f.name.replace(/\.[^.]+$/,'')),hash:'',kind:'',label:'',note:'',dur:0,checked:true,state:''}));
 upQueue=upQueue.concat(items);
 $('scanSummary').innerHTML='扫描 <b>'+all.length+'</b> 个文件 · 识别音频 <b>'+audio.length+'</b> 首'+(skipped?' · 忽略非音频 '+skipped+' 个':'')+' · 正在匹配歌名 / 大小 / 哈希…';
 renderQueue();
 for(const it of items){
  if(seq!==scanSeq)return;
  it.hash=await hashFile(it.file);
  const c=classifyQueueItem(it);it.kind=c.kind;it.label=c.label;it.note=c.note;
  it.checked=c.kind!=='dup';
  renderQueue();
  probeDuration(it).then(d=>{it.dur=d;renderQueue()});
 }
 if(seq===scanSeq)msg('识别完成：新歌与同名新版本已自动勾选，重复文件已自动取消勾选');
}
function previewFiles(){scanFiles($('file').files)}
/* 拖拽文件 / 文件夹（电脑端） */
(function(){const panel=$('uploadPanel');if(!panel)return;
 ['dragenter','dragover'].forEach(ev=>panel.addEventListener(ev,e=>{e.preventDefault();panel.classList.add('drag')}));
 ['dragleave','drop'].forEach(ev=>panel.addEventListener(ev,e=>{e.preventDefault();panel.classList.remove('drag')}));
 panel.addEventListener('drop',async e=>{
  const entries=[...(e.dataTransfer.items||[])].map(x=>x.webkitGetAsEntry&&x.webkitGetAsEntry()).filter(Boolean);
  if(!entries.length){scanFiles(e.dataTransfer.files);return}
  const files=[];
  async function walk(en){if(en.isFile){await new Promise(r=>en.file(f=>{files.push(f);r()},r))}
   else if(en.isDirectory){const rd=en.createReader();let batch;
    do{batch=await new Promise(r=>rd.readEntries(r,()=>r([])));
     for(const c of batch)await walk(c)}while(batch.length)}}
  for(const en of entries)await walk(en);
  scanFiles(files)});
})();
async function publish(){
 const token=ownerToken();
 const items=upQueue.filter(x=>x.checked&&x.state!=='done');
 if(!upQueue.length)return msg('先选择音频文件或文件夹，自动识别后勾选发布');
 if(!items.length)return msg('没有勾选的歌曲：重复文件默认不勾选，可手动勾选');
 if(items.length>1000)return msg('一次最多 1000 首');
 if(!token)return msg('请先进入管理模式');
 const dups=items.filter(x=>x.kind==='dup');
 if(dups.length&&!confirm('勾选中含 '+dups.length+' 首重复文件（与已上线/本批文件完全相同），仍要发布吗？'))return;
 const btn=$('publishBtn');btn.disabled=true;btn.textContent='排队发布中…';
 let ok=0,fail=0;
 for(let i=0;i<items.length;i++){const it=items[i];const f=it.file;
  try{
   it.state='up';renderQueue();
   msg('正在发布 '+(i+1)+'/'+items.length+'：《'+it.title+'》…');
   const buf=await f.arrayBuffer();
   if(!it.hash)it.hash=await hashFile(f);
   const name=it.uploadedName||Date.now()+'-'+i+'-'+f.name.replace(/[^\w.\-一-龥]/g,'_');
   if(!it.uploadedName)await gh('songs/'+encodeURIComponent(name),token,'PUT',
    {message:'Add song '+f.name,content:b64(buf)});
   it.uploadedName=name;let cur=[],sha;
   {const j=await gh('songs.json',token,'GET');sha=j.sha;
    cur=JSON.parse(decodeURIComponent(escape(atob(j.content.replace(/\n/g,'')))))}
   if(!cur.some(s=>s.url==='songs/'+name))cur.unshift({title:it.title,url:'songs/'+name,size:f.size,...(it.hash?{hash:it.hash}:{}),
    date:new Date().toLocaleDateString('sv-SE')});
   await gh('songs.json',token,'PUT',{message:'Update playlist',sha,
    content:btoa(unescape(encodeURIComponent(JSON.stringify(cur,null,2))))});
   adoptSongs(cur);render();ok++;it.state='done';it.checked=false;renderQueue();
  }catch(e){fail++;it.state='fail';renderQueue()}
 }
 btn.disabled=false;btn.textContent='发布选中歌曲';
 msg('批量发布完成：成功 '+ok+' 首'+(fail?'，失败 '+fail+' 首（可重新勾选重试）':'')+' 🎉 正在后台同步歌单…');
 if(ok)[3000,10000,20000,40000,70000].forEach(t=>setTimeout(load,t));
}
/* ===== 逐字歌词平滑刷新 ===== */
function karaokeLoop(){if(!A.paused){syncLyrics();requestAnimationFrame(karaokeLoop)}}
/* ===== 一键添加到主屏幕 ===== */
let deferredPrompt=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredPrompt=e;showInstall()});
window.addEventListener('appinstalled',()=>{(document.getElementById('installBar')||{}).style&&(document.getElementById('installBar').style.display='none');$('installSheet').classList.remove('open');const b=$('installMainBtn');if(b)b.style.display='none';msg('🎉 已添加到主屏幕，桌面点山水图标即可打开')});
function isStandalone(){return matchMedia('(display-mode: standalone)').matches||navigator.standalone}
function isIOS(){return /iphone|ipad|ipod/i.test(navigator.userAgent)}
function isWeChat(){return /micromessenger/i.test(navigator.userAgent)}
function showInstall(){
 if(isStandalone()){const b=$('installMainBtn');if(b)b.style.display='none';return}
 if(localStorage.getItem('installDismissed'))return;
 /* 已去重：仅保留操作区一键添加到主屏幕按钮 */
}
async function oneClickInstall(fromSheet){
 if(isStandalone()){msg('已在主屏幕 App 中打开 🎉');return}
 if(deferredPrompt){deferredPrompt.prompt();const r=await deferredPrompt.userChoice;
  if(r.outcome==='accepted'){(document.getElementById('installBar')||{}).style&&(document.getElementById('installBar').style.display='none');$('installSheet').classList.remove('open')}
  deferredPrompt=null;return}
 showInstallGuide();
}
function showInstallGuide(){
 let steps='';
 if(isWeChat())steps='1️⃣ 点右上角 <b>···</b><br>2️⃣ 选 <b>在 Safari / 浏览器中打开</b><br>3️⃣ 再点本页 <b>添加到主屏幕</b> 按提示添加';
 else if(isIOS())steps='1️⃣ 点 Safari 底部中间的 <b>分享按钮 ⬆️</b><br>2️⃣ 向下滑动，点 <b>添加到主屏幕</b><br>3️⃣ 名称确认 <b>Zack原创音乐</b>，点右上角 <b>添加</b><br>✅ 桌面出现山水音乐图标，点开即听';
 else steps='1️⃣ 点浏览器右上角 <b>⋮ 菜单</b><br>2️⃣ 点 <b>安装应用</b> 或 <b>添加到主屏幕</b><br>3️⃣ 点 <b>安装 / 添加</b> 确认<br>✅ 桌面出现山水音乐图标，点开即听';
 $('installSteps').innerHTML=steps;
 $('installSheetBtn').style.display=deferredPrompt?'':'none';
 $('installSheet').classList.add('open');
}
function dismissInstall(){localStorage.setItem('installDismissed','1')}
if('serviceWorker' in navigator&&location.protocol!=='file:'){window.addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}))}
setTimeout(showInstall,1200);
/* ===== 7 音质选择 ===== */
let quality=localStorage.getItem('quality')||'high';

function qualityLabel(){let b=$('qualityBtn');b.textContent=quality==='high'?'原音':'标准';b.title='切换音质'}
function cycleQuality(){
 quality=quality==='high'?'std':'high';localStorage.setItem('quality',quality);qualityLabel();
 msg(quality==='high'?'原音 · 播放原文件':'标准 · 没有低码率版本时仍播放原文件');
 if(idx>=0&&!songs[idx].parts&&songs[idx].urlStd)play(idx,false,A.currentTime,!A.paused)
}
qualityLabel();
/* ===== 8 定时关闭 / 睡眠模式 ===== */
let sleepAt=0,sleepEndOfSong=false,sleepTimer=null,baseVol=1;
const SLEEP_OPTS=[['关闭',0],['15分钟',15],['30分钟',30],['45分钟',45],['60分钟',60],['90分钟',90],['播完本曲',-1]];
function openSleep(){$('sleepSheet').classList.add('open');renderSleep()}
function renderSleep(){
 $('sleepChips').innerHTML=SLEEP_OPTS.map(([n,m])=>`<span class="chip" onclick="setSleep(${m})">${n}</span>`).join('');
 updateSleepUI();
}
function setSleep(min){
 clearInterval(sleepTimer);sleepAt=0;sleepEndOfSong=false;A.volume=baseVol;
 if(min>0){sleepAt=Date.now()+min*60000;sleepTimer=setInterval(tickSleep,1000)}
 else if(min===-1)sleepEndOfSong=true;
 updateSleepUI();
}
function tickSleep(){
 const left=sleepAt-Date.now();
 if(left<=10000&&left>0)A.volume=Math.max(0,baseVol*left/10000);
 if(left<=0){clearInterval(sleepTimer);sleepAt=0;A.pause();A.volume=baseVol;msg('🌙 定时关闭，已暂停播放')}
 updateSleepUI();
}
function updateSleepUI(){
 let t='';
 if(sleepAt)t='⏰ '+Math.ceil((sleepAt-Date.now())/60000)+'分钟后关闭';
 else if(sleepEndOfSong)t='⏰ 播完本曲关闭';
 $('sleepTag').textContent=t?' · '+t.slice(2):'';
 const sn=$('sleepNow');if(sn)sn.textContent=t||'未开启';
}
const _onended=A.onended;
A.onended=()=>{if(sleepEndOfSong){sleepEndOfSong=false;updateSleepUI();msg('🌙 本曲播完，已停止');return}_onended&&_onended()};
/* ===== 3 评论留言 + 站主管理 ===== */
let remoteComments=[],commentsEnabled=true,selectedLyric='';
const REACTS=[['❤️','好听'],['🌼','送花'],['🫰','比心'],['💰','打赏'],['😘','亲亲']];
let reactCounts={};try{reactCounts=JSON.parse(localStorage.getItem('reactCache')||'{}')}catch(e){}
let pendingReacts=[];try{pendingReacts=JSON.parse(localStorage.getItem('pendingReacts')||'[]')}catch(e){}
let myReacts={};try{myReacts=JSON.parse(localStorage.getItem('myReacts')||'{}')}catch(e){}
const reactLoadedAt={};
const reactKey=(song,r)=>globalKey(song)+'-r'+r;
const reactPending=k=>pendingReacts.filter(x=>x===k).length;
const reactCountOf=(song,r)=>{const k=reactKey(song,r);return (k in reactCounts?reactCounts[k]:0)+reactPending(k)};
function saveReacts(){try{localStorage.setItem('reactCache',JSON.stringify(reactCounts));
 localStorage.setItem('pendingReacts',JSON.stringify(pendingReacts));
 localStorage.setItem('myReacts',JSON.stringify(myReacts))}catch(e){}}
function paintReact(k){document.querySelectorAll('[data-react="'+k+'"]').forEach(el=>{
 const song=songs.find(x=>k.indexOf(globalKey(x)+'-r')===0);
 if(song)el.textContent=reactCountOf(song,+k.slice(-1))})}
let flushingReacts=false;
async function flushReacts(){
 if(!liveSite||flushingReacts||!pendingReacts.length)return;flushingReacts=true;
 while(pendingReacts.length){
  const k=pendingReacts[0];
  try{const v=await abacusFetch(ABACUS+AB_NS+'/'+k,true);
   pendingReacts.shift();reactCounts[k]=v;saveReacts();paintReact(k);
  }catch(e){setTimeout(()=>{flushingReacts=false;flushReacts()},30000);return}
 }
 flushingReacts=false;
}
function loadReacts(song){
 if(!liveSite)return;
 REACTS.forEach((_,r)=>{const k=reactKey(song,r);
  if(reactLoadedAt[k]&&Date.now()-reactLoadedAt[k]<60000)return;
  reactLoadedAt[k]=Date.now();
  abacusFetch(ABACUS_GET+AB_NS+'/'+k,true).then(v=>{
   reactCounts[k]=Math.max(v,reactCounts[k]||0);saveReacts();paintReact(k)}).catch(()=>{delete reactLoadedAt[k]})});
 flushReacts();
}
function giveReact(i,r,btn){
 const song=songs[i];if(!song)return;const k=reactKey(song,r);
 pendingReacts.push(k);myReacts[k]=(myReacts[k]||0)+1;saveReacts();
 if(btn){btn.classList.add('mine');btn.classList.remove('pop');void btn.offsetWidth;btn.classList.add('pop')}
 paintReact(k);flushReacts();
}
let commentKey='',commentDrafts=new Map();
function selectedForNotes(){return songs.find(s=>songKey(s)===commentKey)}
function openNotes(i){
 const song=songs[i]||songs[featureIndex];
 commentKey=song?songKey(song):'';
 $('cmtText').value=commentDrafts.get(commentKey)||'';
 $('cmtMsg').textContent='';
 renderComments();
 if(song)loadReacts(song);
 $('noteSheet').classList.add('open')
}
function closeNotes(){
 commentDrafts.set(commentKey,$('cmtText').value);
 $('noteSheet').classList.remove('open')
}
$('cmtText').oninput=()=>commentDrafts.set(commentKey,$('cmtText').value);
function commentMatches(c,song){
 if(!song)return true;
 if(c.songKey)return c.songKey===songKey(song);
 if(c.track)return c.track===trackId(song);
 return c.song===song.title||song.aliases?.includes(c.song)
}
function renderReacts(song){
 $('reactions').innerHTML=song?REACTS.map(([symbol,label],r)=>{
  const k=reactKey(song,r);
  return '<button class="react'+(myReacts[k]?' mine':'')+'" aria-label="'+label+'鼓励" onclick="reactToSelected('+r+',this)">'+symbol+' <small>'+label+'</small><b data-react="'+k+'">'+reactCountOf(song,r)+'</b></button>'
 }).join(''):''
}
function reactToSelected(r,button){
 const i=songs.findIndex(s=>songKey(s)===commentKey);if(i<0)return;
 giveReact(i,r,button)
}
function commentBadges(){
 const map=new Map();
 for(const c of allComments()){
  if(c.hidden&&!isOwner())continue;
  const k=c.songKey||c.track||'title:'+(c.song||'');map.set(k,(map.get(k)||0)+1)
 }
 return s=>(map.get(songKey(s))||0)+(map.get(trackId(s))||0)+(map.get('title:'+s.title)||0)
}
function refreshManage(){
 const box=$('ownerManage'),select=$('manageTrack');
 box.hidden=!isOwner();
 if(box.hidden)return;
 const last=select.value;
 const html=songs.map(s=>'<option value="'+esc(songKey(s))+'">'+esc(s.title)+(s.size?' · '+fmtSize(s.size):'')+'</option>').join('');
 if(select.innerHTML!==html){
  select.innerHTML=html;if(songs.some(s=>songKey(s)===last))select.value=last
 }
}
function manageSelected(){
 manageSong(songs.findIndex(s=>songKey(s)===$('manageTrack').value))
}
function collabList(){try{return JSON.parse(localStorage.getItem('collabSubs')||'[]')}catch(e){return[]}}
async function copyWeChat(){const ok=await copyText('lzk626');
 $('collabMsg').textContent=ok?'✅ 微信号 lzk626 已复制，去微信添加好友吧':'微信号：lzk626（请手动复制）'}
function openCollab(){$('collabSheet').classList.add('open');renderCollabOwner();
 if(!$('collabName').value)try{$('collabName').value=localStorage.getItem('cmtName')||''}catch(e){}}
function closeCollab(){$('collabSheet').classList.remove('open')}
function renderCollabOwner(){
 const box=$('collabOwner');if(!box)return;
 if(!isOwner()){box.innerHTML='';return}
 const list=collabList();
 box.innerHTML='<h4 style="margin:16px 0 4px">👑 站主查看 · 本机收到的歌词投稿（'+list.length+'）</h4>'
  +(list.length?list.map((c,i)=>`<div class="collabItem"><span class="who">${esc(c.name||'匿名')}</span><span class="when">${new Date(c.ts).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}${c.contact?' · '+esc(c.contact):''}</span><span class="ops"><button onclick="copyCollab(${i})">复制</button><button onclick="deleteCollab(${i})">删除</button></span><div class="txt">${esc(c.lyrics)}</div></div>`).join('')
  :'<div class="cmtHint">暂无投稿。访客提交后会复制文本发给你，你也可以让对方直接发微信。</div>');
}
async function copyCollab(i){const c=collabList()[i];if(!c)return;
 const t='🎼 歌词合作投稿\n称呼：'+(c.name||'匿名')+'\n联系方式：'+(c.contact||'未填')+'\n歌词：\n'+c.lyrics;
 const ok=await copyText(t);$('collabMsg').textContent=ok?'✅ 已复制，可粘贴发送':'请长按手动复制'}
function deleteCollab(i){if(!isOwner()||!confirm('删除这份投稿吗？'))return;
 const list=collabList();list.splice(i,1);
 localStorage.setItem('collabSubs',JSON.stringify(list));renderCollabOwner()}
async function submitCollab(){
 const lyrics=$('collabLyrics').value.trim();
 if(!lyrics){$('collabMsg').textContent='先把歌词写上吧 🎼';return}
 const sub={id:Date.now()+'-'+Math.random().toString(36).slice(2,7),
  name:$('collabName').value.trim(),contact:$('collabContact').value.trim(),
  lyrics,ts:Date.now()};
 const list=collabList();list.unshift(sub);
 localStorage.setItem('collabSubs',JSON.stringify(list.slice(0,100)));
 const t='🎼 歌词合作投稿\n称呼：'+(sub.name||'匿名')+'\n联系方式：'+(sub.contact||'未填')+'\n歌词：\n'+sub.lyrics;
 const ok=await copyText(t);
 $('collabMsg').textContent=ok?'已存本机并复制。请粘贴发送给 Zack（微信 lzk626）。':'已存本机。请手动复制并发送给 Zack（微信 lzk626）。';
 renderCollabOwner()
}
function parseCommentsData(d){
 if(Array.isArray(d))return{enabled:true,comments:d};
 return{enabled:d.enabled!==false,comments:Array.isArray(d.comments)?d.comments:[]};
}
async function loadComments(){
 try{const r=await fetch('comments.json?t='+Date.now(),{cache:'no-store'});
  if(r.ok){const d=parseCommentsData(await r.json());
   remoteComments=d.comments;commentsEnabled=d.enabled}}catch(e){}
 renderComments();
}
function allComments(){
 const local=savedList('comments');
 const seen=new Set(remoteComments.map(c=>c.id));
 return [...local.filter(c=>!seen.has(c.id)).map(c=>({...c,privateNote:true})),...remoteComments]
  .sort((a,b)=>b.ts-a.ts);
}
function esc(t){return String(t).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]))}
function renderComments(){
 const owner=isOwner(),song=selectedForNotes();
 $('noteTitle').textContent=song?'《'+song.title+'》 · 留言与鼓励':'留言与听歌笔记';
 renderReacts(song);$('reactHelp').hidden=!song;
 if(!song&&commentKey){closeNotes();return}
 const counts=commentBadges();
 songs.forEach((s,i)=>{
  const b=$('songRow'+i)?.querySelector('.notes');
  if(b)b.innerHTML=icon('comment')+(counts(s)?'<b>'+counts(s)+'</b>':'')
 });
 $('publicLinks').hidden=!commentsEnabled;
 $('writeIssue').href='https://github.com/'+OWNER+'/'+REPO+'/issues/new?title='+encodeURIComponent('听众留言'+(song?' · 《'+song.title+'》':''));
 $('cmtInfo').textContent=!commentsEnabled?'已关闭新留言。':owner?'管理模式下提交的留言会公开发布。':'个人笔记仅保存在此浏览器。公开留言需登录 GitHub 提交，内容对所有人可见。';
 $('postBtn').textContent=owner?'发布站主留言':'存为本机笔记';
 $('cmtText').placeholder=owner?'站主公开留言':'写下听歌笔记…';
 $('cmtAdmin').style.display=owner?'flex':'none';
 $('cmtToggleBtn').textContent=commentsEnabled?'🚫 关闭评论区':'✅ 开放评论区';
 $('cmtForm').style.display=(commentsEnabled||owner)?'flex':'none';
 let list=allComments().filter(c=>commentMatches(c,song)||!c.song);
 if(!owner)list=list.filter(c=>!c.hidden);
 $('cmtList').innerHTML=list.length?list.slice(0,50).map(c=>{
  const ops=owner&&/^[a-zA-Z0-9_-]+$/.test(c.id)?`<span class="ops">${c.hidden
   ?`<button onclick="shieldComment('${c.id}',false)">恢复</button>`
   :`<button onclick="shieldComment('${c.id}',true)">屏蔽</button>`}<button onclick="deleteComment('${c.id}')">删除</button></span>`:'';
  return `<div class="cmt${c.hidden?' hiddenC':''}"><span class="who">${esc(c.name||'听众')+(c.privateNote?' · 本机笔记':'')}</span>${c.hidden?'<span class="badge">已屏蔽</span>':''}<span class="when">${new Date(c.ts).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}${c.song?' · 《'+esc(c.song)+'》':''}</span>${ops}<div class="txt">${esc(c.text)}</div></div>`}).join('')
  :'';
}
async function saveCommentsRemote(mutator,okMsg){
 const token=ownerToken();
 if(!token){$('cmtMsg').textContent='需要站主令牌才能管理评论';return false}
 try{$('cmtMsg').textContent='正在同步到网站…';
  let cur={enabled:commentsEnabled,comments:remoteComments},sha;
  {const j=await gh('comments.json',token,'GET');sha=j.sha;
   cur=parseCommentsData(JSON.parse(decodeURIComponent(escape(atob(j.content.replace(/\n/g,''))))))}
  mutator(cur);
  await gh('comments.json',token,'PUT',{message:'Moderate comments',sha,
   content:btoa(unescape(encodeURIComponent(JSON.stringify(
    {enabled:cur.enabled,comments:cur.comments.slice(0,500)},null,2))))});
  remoteComments=cur.comments;commentsEnabled=cur.enabled;
  renderComments();
  $('cmtMsg').textContent=okMsg;setTimeout(loadComments,30000);return true;
 }catch(e){$('cmtMsg').textContent='同步失败：'+e.message+'（令牌无效或无权限）';return false}
}
function localMutate(id,fn){
 const local=savedList('comments');
 const i=local.findIndex(c=>c.id===id);if(i<0)return false;
 fn(local,i);localStorage.setItem('comments',JSON.stringify(local));return true;
}
async function shieldComment(id,hide){
 if(!isOwner())return;
 const inRemote=remoteComments.some(c=>c.id===id);
 localMutate(id,(l,i)=>{l[i].hidden=hide});
 if(inRemote)await saveCommentsRemote(cur=>{
   const c=cur.comments.find(x=>x.id===id);if(c)c.hidden=hide},
   hide?'已屏蔽该评论，约1分钟后访客看不到':'已恢复该评论');
 else{renderComments();$('cmtMsg').textContent=hide?'已屏蔽（本机留言）':'已恢复（本机留言）'}
}
async function deleteComment(id){
 if(!isOwner()||!confirm('确定删除这条评论吗？删除后不可恢复。'))return;
 const inRemote=remoteComments.some(c=>c.id===id);
 localMutate(id,(l,i)=>l.splice(i,1));
 if(inRemote)await saveCommentsRemote(cur=>{
   cur.comments=cur.comments.filter(x=>x.id!==id)},'评论已删除，约1分钟后所有人刷新可见');
 else{renderComments();$('cmtMsg').textContent='评论已删除（本机留言）'}
}
async function toggleCommentsEnabled(){
 if(!isOwner())return;
 const target=!commentsEnabled;
 if(!target&&!confirm('关闭评论区后，访客将不能再评论。确定关闭吗？'))return;
 await saveCommentsRemote(cur=>{cur.enabled=target},
  target?'评论区已开放':'评论区已关闭，访客不能再评论，约1分钟后生效');
}
async function postComment(){
 const song=selectedForNotes();if(commentKey&&!song)return;
 if(!commentsEnabled&&!isOwner()){$('cmtMsg').textContent='🔒 评论区已由站主关闭';return}
 const text=$('cmtText').value.trim();if(!text)return;
 const name=$('cmtName').value.trim()||'听众';
 localStorage.setItem('cmtName',name);
 const c={id:Date.now()+'-'+Math.random().toString(36).slice(2,7),name,text,
  song:song?song.title:'',songKey:song?songKey(song):'',track:song?trackId(song):'',ts:Date.now()};
 const local=savedList('comments');local.unshift(c);
 localStorage.setItem('comments',JSON.stringify(local.slice(0,200)));
 $('cmtText').value='';commentDrafts.delete(commentKey);renderComments();
 if(ownerToken()){
  const ok=await saveCommentsRemote(cur=>{cur.comments.unshift(c)},
   '留言已同步，约1分钟后所有人可见 🎉');
  if(!ok)$('cmtMsg').textContent='留言已存本机，同步失败（见上）';
 }else $('cmtMsg').textContent='已存为本机笔记，仅你可见';
}
$('cmtName').value=localStorage.getItem('cmtName')||'';
loadComments();
/* ===== 12 歌词海报 ===== */
let posterBlob=null,posterKind='full';
function pickLyric(i){selectedLyric=lyricLines[i]||'';makePoster()}
function wrapPosterLine(x,text,maxW){const rows=[];let row='';[...text].forEach(ch=>{if(row&&x.measureText(row+ch).width>maxW){rows.push(row);row=ch}else row+=ch});if(row)rows.push(row);return rows.length?rows:['']}
function makeFullPoster(){
 const lines=lyricLines.map(l=>(l||'').trim()).filter(Boolean);
 if(!lines.length){msg('先播放一首有歌词的歌');return}
 posterKind='full';
 const song=idx>=0?songs[idx]:null;
 const W=1080,pad=110;
 const probe=document.createElement('canvas').getContext('2d');
 let fontSize=46,lineH=80;
 probe.font=fontSize+'px "FZJuZhen","方正聚珍","KaiTi","STKaiti","楷体","SimSun","宋体",serif';
 let wrapped=lines.map(l=>wrapPosterLine(probe,l,W-pad*2));
 let totalRows=wrapped.reduce((n,r)=>n+r.length,0);
 const headerH=500,footerH=300;
 let H=headerH+totalRows*lineH+footerH;
 if(H>11000){const k=11000/H;fontSize=Math.max(24,Math.floor(fontSize*k));lineH=Math.max(42,Math.floor(lineH*k));
  probe.font=fontSize+'px "FZJuZhen","方正聚珍","KaiTi","STKaiti","楷体","SimSun","宋体",serif';
  wrapped=lines.map(l=>wrapPosterLine(probe,l,W-pad*2));totalRows=wrapped.reduce((n,r)=>n+r.length,0);
  H=headerH+totalRows*lineH+footerH;}
 const cv=document.createElement('canvas');cv.width=W;cv.height=H;
 const x=cv.getContext('2d');
 const g=x.createLinearGradient(0,0,W,H);
 ['#c08a8a','#cf9a76','#cbb37a','#93a98f','#7fa3a1','#8199b0','#9a8cae'].forEach((c,i,a)=>g.addColorStop(i/(a.length-1),c));
 x.fillStyle=g;x.fillRect(0,0,W,H);
 x.fillStyle='#ffffff2b';
 [[900,240,300],[120,H-260,280],[W-80,H*0.45,190],[60,H*0.68,150]].forEach(([cx,cy,r])=>{x.beginPath();x.arc(cx,cy,r,0,7);x.fill()});
 x.fillStyle='#fffdf8e8';x.beginPath();x.roundRect(54,54,W-108,H-108,36);x.fill();
 x.textAlign='center';x.fillStyle='#007aff';
 x.font='84px sans-serif';x.fillText('♪',W/2,190);
 x.font='bold 72px "FZJuZhen","方正聚珍","KaiTi","STKaiti","楷体","SimSun","宋体",serif';x.fillStyle='#5b4a52';
 wrapPosterLine(x,'《'+(song?song.title:'原创音乐')+'》',W-220).forEach((r,i)=>x.fillText(r,W/2,300+i*86));
 x.font='38px "FZJuZhen","方正聚珍","KaiTi","STKaiti","楷体","SimSun","宋体",serif';x.fillStyle='#8a737d';
 x.fillText((song&&song.style?song.style+' · ':'')+'Zack原创音乐',W/2,392);
 x.strokeStyle='#c08a8a';x.lineWidth=5;x.setLineDash([26,16]);
 x.beginPath();x.moveTo(300,448);x.lineTo(W-300,448);x.stroke();x.setLineDash([]);
 x.font=fontSize+'px "FZJuZhen","方正聚珍","KaiTi","STKaiti","楷体","SimSun","宋体",serif';
 let y=headerH+fontSize;
 wrapped.forEach((rows,li)=>{
  const hot=selectedLyric&&lines[li]===selectedLyric;
  x.fillStyle=hot?'#007aff':'#574b52';
  if(hot)x.font='bold '+fontSize+'px "FZJuZhen","方正聚珍","KaiTi","STKaiti","楷体","SimSun","宋体",serif';
  rows.forEach(r=>{x.fillText(r,W/2,y);y+=lineH});
  if(hot){x.strokeStyle='#cf9a76';x.lineWidth=4;x.setLineDash([18,12]);
   x.beginPath();x.moveTo(W/2-220,y-lineH+18);x.lineTo(W/2+220,y-lineH+18);x.stroke();x.setLineDash([]);
   x.font=fontSize+'px "FZJuZhen","方正聚珍","KaiTi","STKaiti","楷体","SimSun","宋体",serif';}
 });
 const fy=H-190;
 x.strokeStyle='#8199b0';x.lineWidth=5;x.setLineDash([26,16]);
 x.beginPath();x.moveTo(300,fy-70);x.lineTo(W-300,fy-70);x.stroke();x.setLineDash([]);
 x.font='bold 44px "FZJuZhen","方正聚珍","KaiTi","STKaiti","楷体","SimSun","宋体",serif';x.fillStyle='#5b4a52';
 x.fillText('Zack原创音乐',W/2,fy);
 x.font='36px sans-serif';x.fillStyle='#8a737d';
 x.fillText('liuzk2999-bit.github.io',W/2,fy+66);
 x.fillText('免登录 · 点开即听',W/2,fy+122);
 cv.toBlob(b=>{posterBlob=b;$('posterImg').src=URL.createObjectURL(b);
  $('posterWrap').style.display='block';
  $('posterWrap').scrollIntoView({behavior:'smooth',block:'center'})},'image/png');
}
function makePoster(){
 posterKind='single';
 const line=selectedLyric||lyricLines[lyricIdx>=0?lyricIdx:0]||'';
 if(!line){msg('先播放一首有歌词的歌');return}
 const song=idx>=0?songs[idx]:null;
 const cv=document.createElement('canvas');cv.width=1080;cv.height=1350;
 const x=cv.getContext('2d');
 const g=x.createLinearGradient(0,0,1080,1350);
 g.addColorStop(0,'#4a5a52');g.addColorStop(.55,'#8a5a62');g.addColorStop(1,'#007aff');
 x.fillStyle=g;x.fillRect(0,0,1080,1350);
 x.fillStyle='#ffffff22';x.beginPath();x.arc(880,220,300,0,7);x.fill();
 x.beginPath();x.arc(140,1150,260,0,7);x.fill();
 x.fillStyle='#fff';x.textAlign='center';
 x.font='90px sans-serif';x.fillText('♪',540,240);
 x.font='bold 64px "FZJuZhen","方正聚珍","KaiTi","STKaiti","楷体","SimSun","宋体",serif';
 const words=[...line];let rows=[],row='';
 words.forEach(ch=>{if(x.measureText(row+ch).width>860){rows.push(row);row=ch}else row+=ch});
 if(row)rows.push(row);
 rows.forEach((r,i)=>x.fillText(r,540,520+i*110));
 const y=520+rows.length*110+40;
 x.strokeStyle='#cbb37a';x.lineWidth=5;x.setLineDash([26,16]);
 x.beginPath();x.moveTo(340,y);x.lineTo(740,y);x.stroke();x.setLineDash([]);
 x.font='44px "FZJuZhen","方正聚珍","KaiTi","STKaiti","楷体","SimSun","宋体",serif';
 x.fillText('《'+(song?song.title:'原创音乐')+'》 · Zack原创音乐',540,y+110);
 x.font='36px sans-serif';x.fillStyle='#ffffffcc';
 x.fillText('liuzk2999-bit.github.io',540,1240);
 x.fillText('免登录 · 点开即听',540,1300);
 cv.toBlob(b=>{posterBlob=b;$('posterImg').src=URL.createObjectURL(b);
  $('posterWrap').style.display='block';
  $('posterWrap').scrollIntoView({behavior:'smooth',block:'center'})},'image/png');
}
async function sharePoster(){
 if(!posterBlob)return makePoster();
 const f=new File([posterBlob],(posterKind==='full'?'完整歌词海报长图.png':'单句歌词海报.png'),{type:'image/png'});
 if(navigator.canShare&&navigator.canShare({files:[f]}))
  navigator.share({files:[f],title:'歌词海报',text:'《'+(idx>=0?songs[idx].title:'')+'》 '+selectedLyric});
 else downloadPoster();
}
function downloadPoster(){
 if(!posterBlob)return;
 const a=document.createElement('a');a.href=URL.createObjectURL(posterBlob);
 a.download=posterKind==='full'?'完整歌词海报长图.png':'单句歌词海报.png';a.click();
}

load();

document.addEventListener('keydown',e=>{
 if(e.key==='Escape')document.querySelectorAll('.sheet.open').forEach(el=>el.classList.remove('open'))
});
