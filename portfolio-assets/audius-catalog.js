
/* Audius public catalog — anonymous discovery; only eligible public streams enter Sketch Band. */
(() => {
  const $=id=>document.getElementById(id), app=window.SketchBandApp, search=$('band-search'), dropdown=$('band-search-dropdown'), hint=$('band-catalog-hint');
  const API='https://api.audius.co/v1', OML='https://openaudiofoundation.org/open-music-license.pdf';
  let timer,request,serial=0,discovery=[],activeQuery='',lastResults=[],lastState='',activePick=false;
  const time=s=>{const n=Math.max(0,Math.floor(Number(s)||0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};
  const match=(t,q)=>q.toLowerCase().split(/\s+/).every(w=>[t.title,t.artist,t.genre,...(t.labels||[])].join(' ').toLowerCase().includes(w));
  function publicTrack(t){
    if(!t||!t.id||!t.title||!t.user||t.is_streamable!==true||t.is_available===false||t.is_unlisted===true||t.is_stream_gated===true||t.stream_conditions||t.access?.stream===false||t.allowed_api_keys?.length||!(t.duration>0))return null;
    // The default API-enabled recording is subject to the Open Music License. Respect more restrictive alternatives.
    const license=String(t.license||'').trim(),norm=license.toLowerCase();
    let licenseUrl=OML,licenseName='Audius Open Music License';
    if(norm&&norm!=='all rights reserved'&&!norm.includes('open music')){
      if(norm==='attribution cc by'||norm==='cc by'||norm==='attribution'){licenseUrl='https://creativecommons.org/licenses/by/4.0/';licenseName='CC BY';}
      else if(norm.includes('cc0')||norm==='public domain'){licenseUrl='https://creativecommons.org/publicdomain/zero/1.0/';licenseName='CC0 / public domain';}
      else return null;
    }
    const id=String(t.id);
    if(!/^[a-zA-Z0-9]+$/.test(id))return null;
    const path=typeof t.permalink==='string'&&/^\/(?!\/)/.test(t.permalink)?t.permalink:'';
    return {id:'audius:'+id,providerId:id,kind:'audius',title:String(t.title),artist:String(t.user.name||t.user.handle||'Audius artist'),genre:String(t.genre||'Music'),duration:Number(t.duration),source:path?'https://audius.co'+path:'https://audius.co',license:licenseUrl,licenseName,stream:API+'/tracks/'+encodeURIComponent(id)+'/stream?app_name=SketchBand',labels:[]};
  }
  async function getTracks(path,params,signal){
    const query=new URLSearchParams({...params,app_name:'SketchBand'});
    const r=await fetch(API+path+'?'+query,{signal,credentials:'omit'});
    if(!r.ok)throw Error('Catalog request returned HTTP '+r.status);
    if(!(r.headers.get('content-type')||'').includes('application/json'))throw Error('The music service returned an unexpected response.');
    const j=await r.json(), items=Array.isArray(j.data)?j.data:[];
    return items.map(publicTrack).filter(Boolean).filter((t,i,a)=>a.findIndex(x=>x.id===t.id)===i);
  }
  function show(yes){dropdown.hidden=!yes;search.setAttribute('aria-expanded',String(yes));}
  function group(text){const el=document.createElement('div');el.className='band-dropdown-group';el.textContent=text;dropdown.append(el);}
  function message(text){const el=document.createElement('div');el.className='band-dropdown-message';el.textContent=text;dropdown.append(el);}
  function row(t,isRemote){
    const b=document.createElement('button');b.type='button';b.className='band-dropdown-row';b.setAttribute('aria-label','Play '+t.title+' by '+t.artist+' in Sketch Band');
    const icon=document.createElement('span');icon.className='band-dropdown-icon';icon.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5 12 8l-7 4.5z"/></svg>';icon.setAttribute('aria-hidden','true');
    const info=document.createElement('span');info.className='band-track-copy';
    const h=document.createElement('strong');h.textContent=t.title;h.title=t.title;
    const sub=document.createElement('small');sub.textContent=t.artist+' · '+t.genre;sub.title=sub.textContent;info.append(h,sub);
    const tail=document.createElement('span');tail.className='band-dropdown-label';tail.textContent=isRemote?'Play '+time(Math.min(30,t.duration)):time(t.duration);
    b.append(icon,info,tail);b.addEventListener('click',()=>{stopSearch();show(false);search.value=t.title;search.blur();activePick=true;hint.textContent=isRemote?'Audius · live catalog':'Starter recording';isRemote?app.playCatalogTrack(t):app.playById(t.id);});dropdown.append(b);
  }
  function render(q,tracks=[],state='',failure=''){
    dropdown.replaceChildren();show(true);activeQuery=q;lastResults=tracks;lastState=state;
    if(tracks.length){group(q?'Audius · playable search results':'Popular on Audius');tracks.forEach(t=>row(t,true));}
    if(state==='loading')message('Searching Audius…');
    if(state==='error'){
      message(failure||'The music catalog is unavailable. Please try again.');
      const link=document.createElement('a');link.textContent='Open Sketch Band in a separate browser tab';link.href=location.href.split('#')[0]+'#sketch-band';link.target='_blank';link.rel='noopener';link.className='band-catalog-retry-link';dropdown.append(link);
    }
    if(q&&state==='done'&&!tracks.length)message('No eligible public tracks found. Try an artist, title or genre.');
    if(q.length===1)message('Type at least two characters to search the catalog.');
    const local=app.tracks.filter(t=>!q||match(t,q)).slice(0,q?6:4);
    if(local.length){group(q?'Starter recordings':'Try a starter recording');local.forEach(t=>row(t,false));}
    if(!q&&!tracks.length&&state!=='loading'&&state!=='error')message('Search by artist, song title or genre.');
  }
  function stopSearch(){clearTimeout(timer);request?.abort();request=null;serial++;}
  async function run(q,token){
    const ctrl=new AbortController();request=ctrl;
    const timeout=setTimeout(()=>ctrl.abort(),25000);
    try{
      const result=await getTracks('/tracks/search',{query:q,limit:'30'},ctrl.signal);
      if(token!==serial)return;
      render(q,result,'done');hint.textContent=result.length?result.length+' playable matches · Audius':'No playable matches · Audius';
    }catch(e){
      if(token!==serial)return;
      const msg=String(e?.message||'');
      const details=ctrl.signal.aborted?'Catalog request timed out. Try again.':/HTTP (401|403)|sign-in page/.test(msg)?'The catalog did not authorize this request. Please try another query.':/HTTP [0-9]+/.test(msg)?msg+' — please try again.':'The music catalog request failed. Please retry.';
      render(q,[],'error',details);hint.textContent='Catalog unavailable · retry search';
    }finally{clearTimeout(timeout);if(request===ctrl)request=null;}
  }
  function schedule(immediate=false){
    stopSearch();activePick=false;
    const q=search.value.trim(),token=serial;
    if(!q){render('',discovery,discovery.length?'done':'');hint.textContent='Audius · millions of tracks · no login';return;}
    if(q.length<2){render(q,[],'');return;}
    render(q,[],'loading');hint.textContent='Searching live catalog…';timer=setTimeout(()=>run(q,token),immediate?0:350);
  }
  search.addEventListener('input',()=>schedule());
  $('band-search-button').addEventListener('click',()=>{search.blur();schedule(true);});
  search.addEventListener('focus',()=>{if(activePick){search.select();return;}const q=search.value.trim();if(activeQuery===q&&lastState==='done')render(q,lastResults,lastState);else schedule();});
  search.addEventListener('keydown',e=>{
    if(e.key==='Enter'){e.preventDefault();search.blur();schedule(true);}
    else if(e.key==='Escape'){stopSearch();show(false);}
    else if(e.key==='ArrowDown'){e.preventDefault();dropdown.querySelector('button')?.focus();}
  });
  dropdown.addEventListener('keydown',e=>{const btns=[...dropdown.querySelectorAll('button')],i=btns.indexOf(document.activeElement);if(e.key==='ArrowDown'){e.preventDefault();btns[Math.min(i+1,btns.length-1)]?.focus();}else if(e.key==='ArrowUp'){e.preventDefault();if(i<=0)search.focus();else btns[i-1]?.focus();}else if(e.key==='Escape'){search.focus();stopSearch();show(false);}});
  document.addEventListener('click',e=>{const wrap=search.closest('.band-unified-input-wrap');if(!wrap.contains(e.target)&&!dropdown.hidden){stopSearch();show(false);}});
  async function discover(){
    const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),25000);
    try{
      discovery=await getTracks('/tracks/trending',{time:'week',limit:'20'},ctl.signal);
      if(discovery.length)app.setDiscoverTracks(discovery.slice(0,12));
      if(!dropdown.hidden&&!search.value.trim())render('',discovery,'done');
    }catch(e){/* Keep licensed starter tracks visible if discovery is unavailable. */}
    finally{clearTimeout(timeout);}
  }
  // Load only when the project nears the viewport, conserving network on the rest of the portfolio.
  if('IntersectionObserver' in window){
    const obs=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){obs.disconnect();discover();}},{rootMargin:'300px'});
    obs.observe($('sketch-band'));
  }else discover();
  hint.textContent='Audius · millions of tracks · no login';
  hint.dataset.ready='true';
  // Preserve any query typed while the initial scripts were still loading on slow connections.
  if(search.value.trim()||document.activeElement===search)schedule(true);
})();

