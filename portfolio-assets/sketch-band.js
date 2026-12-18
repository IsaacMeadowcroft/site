
/* Sketch Band: client-side audio DSP and multi-label AudioSet instrument mapping. */
const SketchAudio = (() => {
  const R = (id,label,ids,band,kind=id) => ({id,label,ids,band,kind});
  const roles=[
    R('vocal','Vocals',[24,26,27,28,29,30,31,32],'mid','vocal'),
    R('choir','Choir',[25],'mid','choir'),
    R('electricGuitar','Electric guitar',[136,139,140],'mid','electricGuitar'),
    R('acousticGuitar','Acoustic guitar',[135,138,141,134],'mid','acousticGuitar'),
    R('bassGuitar','Bass guitar',[137],'low','bassGuitar'),
    R('uprightBass','Upright bass',[189],'low','uprightBass'),
    R('banjo','Banjo',[142],'mid','banjo'), R('sitar','Sitar',[143],'mid','sitar'),
    R('mandolin','Mandolin',[144,145],'mid','mandolin'),R('ukulele','Ukulele',[146],'mid','ukulele'),
    R('piano','Piano',[147,148,155],'mid','piano'),R('electricPiano','Electric piano',[149],'mid','keys'),
    R('organ','Organ',[150,151,152],'mid','organ'),R('synth','Synthesizer',[153,154,208],'mid','synth'),
    R('pad','Synth pad',[],'mid','synth'),
    R('dj','DJ / synths',[210],'mid','dj'),
    R('drums','Drums',[157,159,160,161,162,163,166,167],'high','drums'),
    R('drumMachine','Drum machine',[158],'high','drumMachine'),
    R('percussion','Hand percussion',[156,165,168,169,170,171,172,87,209],'high','percussion'),
    R('timpani','Timpani',[164],'low','timpani'),R('mallets','Mallet percussion',[173,174,175,176,177,178,195,196,197,200,201,202],'mid','mallets'),
    R('trumpet','Trumpet',[182],'mid','trumpet'),R('trombone','Trombone',[183],'mid','trombone'),
    R('horn','French horn',[181],'mid','horn'),R('brass','Brass',[180,207],'mid','trumpet'),
    R('saxophone','Saxophone',[192],'mid','saxophone'),R('clarinet','Clarinet',[193],'mid','clarinet'),
    R('flute','Flute',[191],'mid','flute'),R('woodwind','Woodwind',[190],'mid','clarinet'),
    R('violin','Violin / fiddle',[186,187],'mid','violin'),R('cello','Cello',[188],'low','cello'),
    R('strings','String section',[184,185],'mid','violin'),R('harp','Harp',[194],'mid','harp'),
    R('harmonica','Harmonica',[203],'mid','harmonica'),R('accordion','Accordion',[204],'mid','accordion'),
    R('bagpipes','Bagpipes',[205],'mid','bagpipes'),R('didgeridoo','Didgeridoo',[206],'low','didgeridoo')
  ];
  const byId=Object.fromEntries(roles.map(r=>[r.id,r]));
  const indexToRole={};roles.forEach(r=>r.ids.forEach(i=>indexToRole[i]=r.id));
  // AudioSet includes genre and vocal-production classes alongside instruments. Preserve them
  // as evidence, not additional bandmates. In particular synthetic singing is NOT proof of a choir.
  const contextGroups={electronic:[234,235,236,237,238,239,240,242],acoustic:[224,225,226,228,230,232,233],music:[132],humanVocal:[24,26,27,28,29,31,32],syntheticVoice:[30],vocalMusic:[249,250]};
  const contextByIndex={};for(const [name,ids] of Object.entries(contextGroups))for(const i of ids)(contextByIndex[i]??=[]).push('$'+name);
  function scoresForCategories(categories){const scores={};for(const c of categories){const value=+c.score||0;if(value<.002)continue;const role=indexToRole[c.index];if(role)scores[role]=Math.max(scores[role]||0,value);for(const key of contextByIndex[c.index]||[])scores[key]=Math.max(scores[key]||0,value);}return scores;}
  const specificFamilies=[
    ['acousticGuitar',['electricGuitar','banjo','sitar','mandolin','ukulele']],
    ['brass',['trumpet','trombone','horn']],['woodwind',['saxophone','clarinet','flute']],
    ['strings',['violin','cello','uprightBass']],['percussion',['drums','drumMachine','timpani','mallets']]
  ];
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const quantile=(xs,q)=>{if(!xs.length)return 0;const ar=Array.from(xs).sort((a,b)=>a-b);return ar[Math.floor((ar.length-1)*q)];};
  const median=xs=>quantile(xs,.5);
  function mono16(buffer,cap=30){
    const count=Math.min(buffer.length,Math.floor(cap*buffer.sampleRate)),n=Math.max(1,Math.floor(count*16000/buffer.sampleRate));
    const out=new Float32Array(n),channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i)),ratio=buffer.sampleRate/16000;
    for(let i=0;i<n;i++){
      const pos=i*ratio,a=Math.floor(pos),b=Math.min(count-1,a+1),p=pos-a;
      let v=0;
      if(ratio>1.5){const end=Math.min(count,pos+ratio);let weight=0;for(let k=a;k<Math.ceil(end);k++){const w=Math.max(0,Math.min(end,k+1)-Math.max(pos,k));for(const ch of channels)v+=ch[k]*w;weight+=w;}out[i]=v/(Math.max(weight,1e-6)*channels.length);}
      else{for(const ch of channels)v+=ch[a]*(1-p)+ch[b]*p;out[i]=v/channels.length;}
    }return out;
  }
  function fftPlan(n){
    const rev=new Uint32Array(n),cos=new Float32Array(n/2),sin=new Float32Array(n/2),bits=Math.log2(n);
    for(let i=0;i<n;i++){let x=i,v=0;for(let j=0;j<bits;j++){v=(v<<1)|(x&1);x>>=1;}rev[i]=v;}
    for(let i=0;i<n/2;i++){cos[i]=Math.cos(-2*Math.PI*i/n);sin[i]=Math.sin(-2*Math.PI*i/n);}
    return {rev,cos,sin};
  }
  function fft(re,im,plan){
    const n=re.length;for(let i=0;i<n;i++){const j=plan.rev[i];if(i<j){let a=re[i];re[i]=re[j];re[j]=a;a=im[i];im[i]=im[j];im[j]=a;}}
    for(let len=2;len<=n;len*=2){const half=len/2,step=n/len;for(let i=0;i<n;i+=len)for(let j=0;j<half;j++){const k=j*step,a=i+j,b=a+half,rr=re[b]*plan.cos[k]-im[b]*plan.sin[k],ii=re[b]*plan.sin[k]+im[b]*plan.cos[k];re[b]=re[a]-rr;im[b]=im[a]-ii;re[a]+=rr;im[a]+=ii;}}
  }
  function analyze(pcm,sr=16000){
    const n=512,hop=160,dt=hop/sr,num=Math.max(1,Math.ceil(pcm.length/hop)),plan=fftPlan(n),re=new Float32Array(n),im=new Float32Array(n),prev=new Float32Array(n/2),hann=Float32Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(n-1)));
    const raw=new Float32Array(num),low=new Float32Array(num),mid=new Float32Array(num),high=new Float32Array(num),rms=new Float32Array(num),hiFlat=new Float32Array(num),hiEnergy=new Float32Array(num),totalEnergy=new Float32Array(num),lowEnergy=new Float32Array(num),midEnergy=new Float32Array(num),spectrum=new Float32Array(num*(n/2)),logBins=Array.from({length:24},()=>new Float32Array(num));
    for(let f=0;f<num;f++){
      const off=f*hop-n/2;let energy=0;for(let j=0;j<n;j++){const a=pcm[off+j]||0;re[j]=a*hann[j];im[j]=0;energy+=a*a;}
      rms[f]=Math.sqrt(energy/n);fft(re,im,plan);
      let lo=0,mi=0,hi=0,hSum=0,hLog=0,nHi=0,hPower=0,power=0,lPower=0,mPower=0;
      for(let k=1;k<n/2;k++){
        const hz=k*sr/n,amp=Math.hypot(re[k],im[k]),mag=Math.log1p(amp*.45),delta=Math.max(0,mag-prev[k]);
        prev[k]=mag;power+=amp*amp;spectrum[f*(n/2)+k]=amp;const lb=clamp(Math.floor(Math.log2(Math.max(32,hz)/32)*3),0,23);logBins[lb][f]+=amp*amp;
        if(hz<240){lo+=delta;lPower+=amp*amp;}else if(hz<2200){mi+=delta;mPower+=amp*amp;}else {hi+=delta;hSum+=amp;hLog+=Math.log(amp+1e-7);nHi++;hPower+=amp*amp;}
      }
      hiFlat[f]=hSum>1e-5?Math.exp(hLog/Math.max(1,nHi))/(hSum/Math.max(1,nHi)+1e-7):0;
      hiEnergy[f]=hPower;lowEnergy[f]=lPower;midEnergy[f]=mPower;totalEnergy[f]=power;
      low[f]=lo;mid[f]=mi*.22;high[f]=hi*.16;raw[f]=lo*.63+mi*.22+hi*.14;
    }
    const flux=new Float32Array(num);let running=0;const span=23;
    for(let i=0;i<num;i++){running+=raw[i];if(i>=span)running-=raw[i-span];flux[i]=Math.max(0,raw[i]-(running/Math.min(i+1,span))*.70);}
    function normalize(x){const p=quantile(x,.94)||1;return Float32Array.from(x,v=>clamp(v/p,0,2));}
    const onset=normalize(flux),normRms=normalize(rms),bands={low:normalize(low),mid:normalize(mid),high:normalize(high)};
    // Flux measures change; power measures sound level. Keep them separate so a sustained note
    // can remain loud even when it has no new attack. Smooth level with a short attack/release.
    function levelEnvelope(values,isPower=true){
      const amplitudes=Float32Array.from(values,v=>isPower?Math.sqrt(v):v),ref=quantile(amplitudes,.94)||1e-8,out=new Float32Array(num);let state=0;
      for(let i=0;i<num;i++){const amp=rms[i]<.0015?0:Math.pow(clamp(amplitudes[i]/Math.max(ref,1e-7)),.85);state+=(amp-state)*(amp>state?.46:.085);out[i]=state;}
      return out;
    }
    const levels={low:levelEnvelope(lowEnergy),mid:levelEnvelope(midEnergy),high:levelEnvelope(hiEnergy),mix:levelEnvelope(rms,false)};
    // Compact soft harmonic/percussive masking. Five time taps and five frequency taps
    // estimate a sustained partial versus broadband transient without a heavy source model.
    // Seven spectral groups then give instrument families distinct envelopes and attack cues.
    function middle5(a,b,c,d,e){if(a>b)[a,b]=[b,a];if(c>d)[c,d]=[d,c];if(a>c){[a,c]=[c,a];[b,d]=[d,b];}if(b>e)[b,e]=[e,b];if(b>c)[b,c]=[c,b];if(d>e)[d,e]=[e,d];return Math.min(c,d,e);}
    const cuts=[120,240,480,850,1450,2600],width=n/2;
    const rawPower=Array.from({length:7},()=>new Float32Array(num)),harmPower=Array.from({length:7},()=>new Float32Array(num)),harmFlux=Array.from({length:7},()=>new Float32Array(num)),rawFlux=Array.from({length:7},()=>new Float32Array(num));
    const lastMag=new Float32Array(width);
    for(let f=0;f<num;f++){
      const base=f*width,back8=Math.max(0,f-8)*width,back4=Math.max(0,f-4)*width,forward4=Math.min(num-1,f+4)*width,forward8=Math.min(num-1,f+8)*width;
      for(let k=1;k<width;k++){
        const a=spectrum[base+k],hz=k*sr/n;let b=0;while(b<cuts.length&&hz>=cuts[b])b++;
        const H=middle5(spectrum[back8+k],spectrum[back4+k],a,spectrum[forward4+k],spectrum[forward8+k]);
        const P=middle5(spectrum[base+Math.max(1,k-6)],spectrum[base+Math.max(1,k-3)],a,spectrum[base+Math.min(width-1,k+3)],spectrum[base+Math.min(width-1,k+6)]);
        const mask=H*H/(H*H+P*P+1e-10),mag=Math.log1p(a*.45),rise=Math.max(0,mag-lastMag[k]);lastMag[k]=mag;
        rawPower[b][f]+=a*a;harmPower[b][f]+=a*a*mask*mask;rawFlux[b][f]+=rise;harmFlux[b][f]+=rise*(.18+.82*mask);
      }
    }
    const spectral={raw:rawPower,harm:harmPower,rawFlux,harmFlux};
    // A second attack cue uses relative log-band changes, a local floor, and peak prominence.
    // This avoids interpreting every shimmering modulation of a quiet sustained sound as a new note.
    const novelty=new Float32Array(num);
    for(const bin of logBins){const ref=Math.sqrt(quantile(bin,.96)||1e-10);let prev=0;for(let i=0;i<num;i++){const level=Math.sqrt(bin[i])/Math.max(ref,1e-7),val=Math.log1p(35*level);if(level>.012)novelty[i]+=Math.max(0,val-prev);prev=val;}}
    const noveltyBase=new Float32Array(num);let local=0;for(let i=0;i<num;i++){local+=novelty[i];if(i>=19)local-=novelty[i-19];noveltyBase[i]=Math.max(0,novelty[i]-local/Math.min(19,i+1)*.64);}
    const noveltyNorm=normalize(noveltyBase),noveltyEvents=[];
    const gate=Math.max(.13,quantile(noveltyNorm,.84)*.72);
    for(let i=2;i<num-2;i++){const v=noveltyNorm[i];if(v<gate||rms[i]<.0015||v<noveltyNorm[i-1]||v<noveltyNorm[i+1]||v<noveltyNorm[i-2]||v<noveltyNorm[i+2])continue;
      const near=Math.min(noveltyNorm[Math.max(0,i-3)],noveltyNorm[Math.min(num-1,i+3)]);if(v-near<.10)continue;
      const ev={time:i*dt,strength:clamp(v*.76+levels.mix[i]*.24)};const last=noveltyEvents[noveltyEvents.length-1];if(last&&ev.time-last.time<.065){if(ev.strength>last.strength)noveltyEvents[noveltyEvents.length-1]=ev;}else noveltyEvents.push(ev);
    }
    const eventList=(flow,section)=>{
      const events=[],q=quantile(flow,.82),floor=Math.max(.13,q*.63);
      for(let i=2;i<num-2;i++){
        if(flow[i]<floor||flow[i]<flow[i-1]||flow[i]<flow[i+1]||flow[i]<flow[i-2]||flow[i]<flow[i+2]||rms[i]<.0015)continue;
        // The FFT is centered. Backtrack at most 20 ms from the flux peak to its audible attack.
        let a=i;while(a>Math.max(0,i-2)&&flow[a-1]>flow[i]*.34&&flow[a-1]<=flow[a])a--;
        const strength=clamp(.58*Math.min(1,flow[i])+.42*(levels[section]?.[i]||levels.mix[i]));
        if(events.length&&a*dt-events[events.length-1].time<.055){if(strength>events[events.length-1].strength)events.pop();else continue;}
        events.push({time:a*dt,strength});
      }
      return events;
    };
    const attacks={low:eventList(bands.low,'low'),mid:eventList(bands.mid,'mid'),high:eventList(bands.high,'high'),mix:eventList(onset,'mix')};
    let bestLag=0,best=-Infinity,rawCorr=0;
    const mean=onset.reduce((a,b)=>a+b,0)/num,ac=[];
    for(let lag=Math.round(.28/dt);lag<=Math.round(1.10/dt);lag++){
      let sum=0,denA=0,denB=0;for(let i=lag;i<num;i++){const a=onset[i]-mean,b=onset[i-lag]-mean;sum+=a*b;denA+=a*a;denB+=b*b;}
      const corr=sum/(Math.sqrt(denA*denB)||1);ac[lag]=corr;const bpm=60/(lag*dt),prior=Math.exp(-(((bpm-116)/65)**2))*.06;
      if(corr+prior>best){best=corr+prior;bestLag=lag;rawCorr=corr;}
    }
    // Correct common half-time/double-time ambiguities only when the alternate lag has meaningful evidence.
    if(bestLag&&60/(bestLag*dt)<78){
      const candidate=Math.round(bestLag/2);
      const nearby=[candidate-1,candidate,candidate+1].filter(k=>Number.isFinite(ac[k])).sort((a,b)=>ac[b]-ac[a])[0];
      if(nearby&&ac[nearby]>Math.max(.12,rawCorr*.45)){bestLag=nearby;rawCorr=ac[nearby];}
    }
    if(bestLag&&60/(bestLag*dt)>175){
      const candidate=bestLag*2;
      const nearby=[candidate-1,candidate,candidate+1].filter(k=>Number.isFinite(ac[k])).sort((a,b)=>ac[b]-ac[a])[0];
      if(nearby&&ac[nearby]>Math.max(.12,rawCorr*.75)){bestLag=nearby;rawCorr=ac[nearby];}
    }
    // Refine the phase of the beat grid, then align to nearby detected onsets.
    const peaks=[];for(let i=2;i<num-2;i++)if(onset[i]>.22&&onset[i]>=onset[i-1]&&onset[i]>=onset[i+1]&&onset[i]>=onset[i-2]&&onset[i]>=onset[i+2]&&(!peaks.length||i-peaks[peaks.length-1]>5))peaks.push(i);
    let phase=0,phaseScore=-1;
    if(bestLag){for(let p=0;p<bestLag;p++){let score=0;for(let i=p;i<num;i+=bestLag){let hit=0;for(let a=Math.max(0,i-4);a<=Math.min(num-1,i+4);a++)hit=Math.max(hit,onset[a]);score+=hit;}if(score>phaseScore){phaseScore=score;phase=p;}}}
    const beats=[];if(bestLag&&rawCorr>.035&&peaks.length>=4){
      const left=ac[bestLag-1]||0,right=ac[bestLag+1]||0,den=left-2*rawCorr+right;
      const period=bestLag+(Math.abs(den)>1e-6?clamp(.5*(left-right)/den,-.45,.45):0);
      let clock=phase,drift=0;
      while(clock<num){const target=clock+drift,near=Math.round(target),radius=Math.min(8,Math.round(period*.16));let bestScore=-1,k=clamp(near,0,num-1);
        for(let j=Math.max(0,near-radius);j<=Math.min(num-1,near+radius);j++){const score=(onset[j]*.72+bands.low[j]*.28)*Math.exp(-Math.abs(j-target)/Math.max(2,radius));if(score>bestScore){bestScore=score;k=j;}}
        let time=target*dt;if(bestScore>.12){time=k*dt;drift=clamp(drift+(k-target)*.22,-period*.23,period*.23);}
        if(!beats.length||time-beats[beats.length-1]>.19)beats.push(+time.toFixed(3));clock+=period;
      }
    }
    const wave=Array.from({length:96},(_,k)=>{let max=0;const a=Math.floor(k*pcm.length/96),b=Math.floor((k+1)*pcm.length/96);for(let j=a;j<b;j++)max=Math.max(max,Math.abs(pcm[j]));return max;});
    const rhythmConfidence=clamp(rawCorr*2);
    // Corroborate percussion with the observed audio, not BPM or genre alone.
    // Repeated broadband, noise-like attacks distinguish a drum pattern from most pitched ostinatos.
    function correlation(xs,lag){
      if(lag<1||lag>=xs.length)return 0;
      const mean=xs.reduce((a,b)=>a+b,0)/xs.length;
      let a=0,b=0,c=0;for(let i=lag;i<xs.length;i++){const u=xs[i]-mean,v=xs[i-lag]-mean;a+=u*v;b+=u*u;c+=v*v;}
      return a/(Math.sqrt(b*c)||1);
    }
    let periodicity=0;
    if(bestLag)for(const l of [bestLag,2*bestLag])for(let shift=-2;shift<=2;shift++)periodicity=Math.max(periodicity,correlation(high,l+shift));
    const hiQ=quantile(high,.85),hiMed=median(high),activeFlat=[];
    for(let i=0;i<num;i++)if(high[i]>=hiQ&&high[i]>.002&&hiEnergy[i]>totalEnergy[i]*.0015)activeFlat.push(hiFlat[i]);
    const flatness=median(activeFlat),modulation=quantile(high,.94)/(hiMed+1e-6);
    const share=Math.sqrt(hiEnergy.reduce((a,b)=>a+b,0)/(totalEnergy.reduce((a,b)=>a+b,0)||1));
    const hits=[],pulseFlow=new Float32Array(num);
    for(let i=0;i<num;i++)pulseFlow[i]=clamp(Math.max(bands.low[i]*.82,bands.high[i],bands.mid[i]*.52),0,2);
    for(let i=2;i<num-2;i++){
      const hiHit=high[i]>=hiQ&&hiFlat[i]>.34&&hiEnergy[i]>totalEnergy[i]*.0015;
      const loHit=bands.low[i]>.82&&onset[i]>.32;
      if((hiHit||loHit)&&pulseFlow[i]>=pulseFlow[i-1]&&pulseFlow[i]>=pulseFlow[i+1]&&(!hits.length||i-hits[hits.length-1]>=5))hits.push(i);
    }
    const enough=num*dt>=6&&beats.length>=8&&hits.length>=Math.max(8,beats.length*.5)&&activeFlat.length>=8;
    const strong=enough&&rhythmConfidence>=.26&&periodicity>=.30&&flatness>=.43&&modulation>=1.6&&share>=.035;
    const confidence=strong?clamp(.35*periodicity+.30*flatness+.20*rhythmConfidence+.15*Math.min(1,share/.13)):0;
    // For animation, identify individual kick / snare / hat-like attacks. A bass note alone
    // is not a drum: require a short, low-heavy attack or noise-like upper-band transients.
    const drumEvents=[];
    for(let i=2;i<num-2;i++){
      const f=totalEnergy[i]||1e-8,lowShare=lowEnergy[i]/f,upperShare=hiEnergy[i]/f;
      const hiHit=hiFlat[i]>.37&&upperShare>.004&&high[i]>=Math.max(hiQ*.61,hiMed*1.8)&&bands.high[i]>.27;
      const later=Math.min(num-1,i+9),earlier=Math.max(0,i-4);
      const lowHit=lowShare>.54&&bands.low[i]>.65&&lowEnergy[i]>lowEnergy[earlier]*1.7&&lowEnergy[later]<lowEnergy[i]*.75&&(hiHit||hiFlat[i]>.32||hiEnergy[i]/f>.0015);
      if(!(hiHit||lowHit)||rms[i]<.003)continue;
      const local=hiHit?bands.high:bands.low;if(local[i]<local[i-1]||local[i]<local[i+1])continue;
      const type=lowHit?'kick':bands.mid[i]>.40?'snare':'hat',v=clamp(.64*Math.min(1,local[i])+.36*(type==='kick'?levels.low[i]:levels.high[i]));
      let start=i;while(start>Math.max(0,i-2)&&local[start-1]>local[i]*.35&&local[start-1]<=local[start])start--;
      const powerBand=type==='kick'?lowEnergy:type==='snare'?midEnergy:hiEnergy,peakAt=Math.max(...powerBand.subarray(i,Math.min(num,i+6))),baseline=powerBand[Math.max(0,i-4)]||0;
      const rawVelocity=Math.sqrt(Math.max(0,peakAt-baseline*.62));
      const event={time:start*dt,strength:v,type,rawVelocity};const last=drumEvents[drumEvents.length-1];
      if(last&&event.time-last.time<.045){if(event.strength>last.strength||type==='kick'&&last.type!=='kick')drumEvents[drumEvents.length-1]=event;continue;}drumEvents.push(event);
    }
    const velocityRef={};for(const type of ['kick','snare','hat'])velocityRef[type]=quantile(drumEvents.filter(e=>e.type===type).map(e=>e.rawVelocity),.9)||1;
    for(const e of drumEvents){const relative=clamp(e.rawVelocity/velocityRef[e.type]);e.strength=clamp(.12*e.strength+.88*Math.pow(relative,.8));delete e.rawVelocity;}
    const percussion={strong,confidence,periodicity,flatness,modulation,share,hits:hits.map(i=>i*dt),flow:pulseFlow,events:drumEvents};
    return {duration:pcm.length/sr,bpm:beats.length>=3?Math.round(60/(bestLag*dt)):0,beatConfidence:rhythmConfidence,beats,onsets:peaks.map(i=>i*dt),onset,bands,rms:normRms,dt,wave,percussion,levels,attacks,spectral,noveltyEvents,novelty:noveltyNorm};
  }
  function recent(times,t){let a=0,b=times.length;while(a<b){const m=(a+b)>>1;if(times[m]<=t)a=m+1;else b=m;}return a?times[a-1]:-99;}
  const bandForRole=role=>role.band||'mid';
  const drumRoles=new Set(['drums','drumMachine','percussion','timpani']);
  const voices=new Set(['vocal','choir']);
  const levelAt=(xs,i)=>xs?.[clamp(i,0,Math.max(0,(xs?.length||1)-1))]||0;
  function indexAt(events,t){let a=0,b=events?.length||0;while(a<b){const m=(a+b)>>1;if(events[m].time<=t+1e-6)a=m+1;else b=m;}return a-1;}
  function levelState(v){return v<.065?0:v<.34?1:v<.66?2:3;}
  function demoPulse(p,t,bpm){
    const events=p.events;let a=0,b=events.length;while(a<b){const m=(a+b)>>1;if(events[m][0]<=t+1e-6)a=m+1;else b=m;}
    const entered=!!events.length&&t>=events[0][0]-1e-6,beatAge=bpm?t%(60/bpm):0,beatIndex=bpm?Math.floor(t*bpm/60):0;
    if(!a)return {pulse:0,energy:0,level:0,entered,entrance:events[0]?.[0]??Infinity,beatIndex,beatPulse:0};
    const n=events[a-1],age=Math.max(0,t-n[0]),pulse=Math.exp(-age*14)*n[2];let energy=0;
    for(let i=a-1;i>=Math.max(0,a-14);i--){const e=events[i],dt=t-e[0];if(dt<e[1]+.12){const envelope=Math.min(1,Math.max(0,(e[1]+.12-dt)/.12));energy=Math.max(energy,e[2]*envelope);}}
    if(drumRoles.has(p.role))energy=Math.max(energy,pulse);
    const next=events[a],windup=next?clamp(1-(next[0]-t)/.09)*next[2]:0;
    return {pulse:clamp(pulse),energy:clamp(energy),level:levelState(energy),entered,entrance:events[0][0],eventIndex:a-1,hitKind:drumRoles.has(p.role)?['kick','hat','snare','hat'][(a-1)%4]:undefined,windup,beatIndex,beatPulse:energy>.065?Math.exp(-beatAge*11):0};
  }
  function modelGate(result,role,analysis,credited=false){
    const frames=result?.windows||[],n=analysis.onset.length,dt=analysis.dt;
    if(!frames.length)return null;
    const contextual=result.lineup?.some(r=>r.source==='electronic');
    const key=role.id==='vocal'&&contextual?'$humanVocal':role.id;
    const value=w=>role.id==='dj'?Math.max(w.scores.$electronic||0,w.scores.synth||0,w.scores.drumMachine||0,w.scores.dj||0):w.scores[key]||0;
    const vals=frames.map(value),peak=Math.max(0,...vals),reference=Math.max(quantile(vals,.85),peak*.45);
    // A credited role may not be recognized by this weak model; then use its frequency-band activity.
    if(peak<.009||credited&&peak<.024||role.id==='dj'&&peak<.020)return null;
    const cutoff=Math.max(.0045,Math.min(.055,reference*.29)),gate=new Float32Array(n);let j=0;
    for(let i=0;i<n;i++){
      const t=i*dt;while(j+1<frames.length&&frames[j+1].time<=t)j++;
      const a=frames[j],b=frames[j+1],f=b?clamp((t-a.time)/Math.max(.01,b.time-a.time)):0;
      const score=vals[j]*(1-f)+(vals[j+1]||0)*f;
      gate[i]=clamp((score-cutoff*.72)/(cutoff*1.20));
    }
    // Bridge at most a quarter-second between confirmed windows, keeping delayed entrances
    // and genuine rests. Smooth the gate rather than letting weak 1-second labels strobe.
    let lastHigh=-Infinity;for(let i=0;i<n;i++){if(gate[i]>.45)lastHigh=i;else if(i-lastHigh<=Math.round(.22/dt))gate[i]=Math.max(gate[i],.40*Math.exp(-(i-lastHigh)*dt*3));}
    return gate;
  }
  // Spectral weights are broad physical register profiles, not claimed separated stems.
  // For weak/absent temporal ML evidence they still distinguish bass, sax, trumpet, guitar,
  // mallets and keys instead of sending all mid-frequency players an identical pulse.
  const profiles={
    bassGuitar:[1,.9,.32,.12,.055,.025,.012],uprightBass:[1,.9,.36,.11,.04,.02,.01],cello:[.5,1,.95,.48,.22,.08,.025],
    electricGuitar:[.06,.40,.95,1,.85,.53,.25],acousticGuitar:[.03,.35,.9,1,.72,.45,.42],banjo:[.01,.12,.5,.95,1,.7,.55],ukulele:[.01,.16,.82,1,.8,.62,.4],mandolin:[.01,.10,.45,.9,1,.95,.55],sitar:[.03,.28,.8,1,.7,.8,.55],
    piano:[.11,.55,.95,1,.83,.60,.28],electricPiano:[.07,.55,.94,1,.86,.35,.12],organ:[.15,.5,.90,1,.75,.43,.13],synth:[.12,.44,.87,1,.83,.64,.31],pad:[.08,.4,.8,1,.9,.6,.3],
    vocal:[.025,.22,.85,1,.95,.64,.21],choir:[.025,.20,.85,1,.94,.58,.19],
    trumpet:[.008,.04,.23,.72,1,.88,.58],brass:[.03,.17,.57,.92,1,.75,.38],trombone:[.06,.6,1,.9,.52,.26,.09],horn:[.07,.66,1,.87,.44,.16,.06],
    saxophone:[.02,.23,.78,1,.94,.42,.19],clarinet:[.03,.20,.79,1,.77,.50,.18],woodwind:[.03,.18,.74,1,.91,.54,.20],flute:[.005,.03,.32,.72,1,.73,.12],
    violin:[.01,.15,.65,1,.95,.85,.48],strings:[.035,.32,.82,1,.92,.63,.28],harp:[.07,.53,1,.95,.63,.35,.22],mallets:[.01,.08,.55,.93,1,.82,.47],harmonica:[.015,.2,.64,.95,1,.83,.3],accordion:[.06,.39,.84,1,.8,.63,.27],bagpipes:[.03,.29,.75,1,.92,.82,.35],didgeridoo:[1,.7,.3,.2,.1,.06,.02]
  };
  const sustained=new Set(['vocal','choir','trumpet','trombone','horn','brass','saxophone','clarinet','woodwind','flute','violin','strings','cello','organ','pad','accordion','harmonica','bagpipes','didgeridoo']);
  function profileTrack(analysis,role){
    const sp=analysis.spectral;if(!sp||!profiles[role.id])return null;const n=analysis.onset.length,dt=analysis.dt,w=profiles[role.id],amp=new Float32Array(n),flux=new Float32Array(n),level=new Float32Array(n),isSustain=sustained.has(role.id)||role.id==='organ',pluck=!isSustain;
    for(let i=0;i<n;i++){let pow=0,f=0;for(let b=0;b<w.length;b++){
      // Retain a little raw transient energy for plucked attacks, but don't let a cymbal
      // drive all the melody players. Wind and vocal motion prioritizes harmonic power.
      pow+=w[b]*(sp.harm[b][i]*(isSustain?.89:.76)+sp.raw[b][i]*(isSustain?.11:.24));
      f+=w[b]*(sp.harmFlux[b][i]*(isSustain?.82:.62)+sp.rawFlux[b][i]*(isSustain?.18:.38));
    }amp[i]=Math.sqrt(pow);flux[i]=f;}
    const ref=quantile(amp,.97)||1,low=quantile(amp,.25),high=quantile(amp,.91),range=high-low,contrastWeight=range>ref*.17?.32:0;let smooth=0;
    for(let i=0;i<n;i++){const a=clamp(amp[i]/ref),contrast=range>1e-6?clamp((amp[i]-low)/range):a,mix=analysis.levels?.mix?.[i]||0;const v=(a*(1-contrastWeight)+contrast*contrastWeight)*(range<ref*.14?.71:.96)*Math.min(1,.62+mix*1.25);smooth+=(v-smooth)*(v>smooth? .74:isSustain?.17:.25);level[i]=smooth;}
    const refFlux=quantile(flux,.94)||1e-5,normalized=Float32Array.from(flux,v=>clamp(v/refFlux,0,2));
    // For each role, combine the register-specific cue and multiband attack confirmation.
    // A weak novelty peak must be corroborated; a pronounced quiet solo attack can stand alone.
    const global=analysis.noveltyEvents||[],events=[],q=quantile(normalized,.84),minGap=isSustain?.105:.066;let gp=0;
    for(let i=2;i<n-2;i++){
      const v=normalized[i];if(v<Math.max(.15,q*.68)||level[i]<.035||v<normalized[i-1]||v<normalized[i+1]||v<normalized[i-2]||v<normalized[i+2])continue;
      const time=i*dt;while(gp+1<global.length&&Math.abs(global[gp+1].time-time)<=Math.abs(global[gp].time-time))gp++;
      const confirm=global[gp]&&Math.abs(global[gp].time-time)<=.055,localFloor=Math.min(normalized[Math.max(0,i-4)],normalized[Math.min(n-1,i+4)]),prominence=v-localFloor;
      if(prominence<.12||!confirm&&(v<1.04||prominence<.56))continue;
      const anchor=confirm?global[gp].time:time;
      const strength=clamp((.43*Math.min(1,v)+.57*level[i])*(confirm?1:level[i]<.4?.54:.75));const ev={time:anchor,strength};const previous=events[events.length-1];
      if(previous&&ev.time-previous.time<minGap){if(ev.strength>previous.strength)events[events.length-1]=ev;continue;}events.push(ev);
    }
    return {level,events};
  }
  function polishBeatAnalysis(analysis,genre='',known=false){
    if(!analysis||known)return analysis;
    // A rubato or ambiguous pulse should not force a fictitious metronome on a soloist.
    // In dance/hip-hop, keep the actual audio-derived pulse; use a half-time main beat in fast hip-hop.
    const classical=/classical|solo piano|score/i.test(String(genre));
    if(analysis.beatConfidence<(classical?.40:.19))return {...analysis,beats:[],bpm:0};
    if(/hip.?hop|rap|lo.?fi/i.test(String(genre))&&analysis.bpm>147&&analysis.bpm<195&&analysis.beats?.length>6){
      const a=analysis.beats;let sum=[0,0];for(let i=0;i<a.length;i++)sum[i%2]+=(analysis.bands.low[Math.round(a[i]/analysis.dt)]||0);const offset=sum[1]>sum[0]?1:0;
      return {...analysis,bpm:Math.round(analysis.bpm/2),beats:a.filter((_,i)=>i%2===offset)};
    }
    return analysis;
  }
  function performanceTimeline(analysis,result,roster,credited=false){
    if(!analysis)return null;const n=analysis.onset.length,dt=analysis.dt,levels=analysis.levels||{...analysis.bands,mix:analysis.rms},mix=levels.mix||analysis.rms;
    const allBeats=analysis.beats||[],byRole={};
    const attacks=analysis.attacks||Object.fromEntries(['low','mid','high','mix'].map(k=>[k,(analysis.onsets||[]).map(t=>({time:t,strength:clamp(levelAt(analysis.bands[k]||analysis.onset,Math.round(t/dt)))}))]));
    for(const role of roster){
      const isDrum=drumRoles.has(role.id),isDJ=role.id==='dj',modelItem=result?.lineup?.find(r=>r.id===role.id),inferredDrum=modelItem?.source==='rhythm',gate=isDrum&&inferredDrum?null:modelGate(result,role,analysis,credited),band=bandForRole(role),amp=new Float32Array(n);
      const profile=!isDrum&&!isDJ?profileTrack(analysis,role):null,level=profile?.level||levels[band]||levels.mid||mix;
      const melodicCount=roster.filter(r=>!drumRoles.has(r.id)&&r.id!=='dj').length,solo=roster.length===1&&!analysis.percussion?.strong;
      let events=isDrum?(analysis.percussion?.events||[]):isDJ?(analysis.noveltyEvents?.length?analysis.noveltyEvents:attacks.mix||[]):profile?.events?.length?profile.events:(attacks[band]||attacks.mix||[]);
      if(isDrum){
        const dense=events.length/Math.max(1,analysis.duration),confirmed=credited||!!modelItem&&modelItem.source!=='rhythm'&&modelItem.score>=.025;
        if((!events.length||dense<1.35&&confirmed)&&(!analysis.percussion?.events||analysis.percussion?.strong||confirmed)){
          const existing=events.slice(),fallback=(analysis.percussion?.hits||analysis.onsets||[]).map(t=>{const i=Math.round(t/dt),low=levelAt(analysis.bands.low,i),mid=levelAt(analysis.bands.mid,i),hi=levelAt(analysis.bands.high,i),type=low>Math.max(mid,hi)*1.16?'kick':hi>mid*1.3?'hat':'snare';return {time:t,strength:clamp(.54*levelAt(analysis.percussion?.flow||analysis.onset,i)+.42*levelAt(type==='kick'?levels.low:type==='hat'?levels.high:levels.mid,i)),type};});
          // Credited acoustic drums are often quiet; add only strong detected onsets near a
          // beat/subdivision or a broadband transient. Never invent a note on a bare grid.
          for(const e of fallback){if(existing.some(h=>Math.abs(h.time-e.time)<.065)||e.strength<.40)continue;const beatNear=allBeats.some(b=>Math.abs(b-e.time)<.09||Math.abs(b+(allBeats[1]-allBeats[0])*.5-e.time)<.07);if(confirmed&&beatNear||analysis.percussion?.strong)existing.push(e);}
          events=existing.sort((a,b)=>a.time-b.time);
        }
        if(role.id==='percussion'&&roster.some(r=>r.id==='drums'||r.id==='drumMachine'))events=events.filter(e=>e.type==='hat'||e.type==='snare'&&e.strength<.64);
        else if(role.id==='timpani')events=events.filter(e=>e.type==='kick');
      }
      // An inferred drummer enters at the beginning of a qualifying cluster, not at the first isolated transient.
      if(isDrum&&inferredDrum&&events.length){const first=events.findIndex((e,j)=>events[j+1]&&events[j+2]&&events[j+2].time-e.time<1.45&&events[j+1].time-e.time<.9);if(first>=0)events=events.slice(first);else events=[];}
      if(gate&&!isDJ)events=events.filter(e=>levelAt(gate,Math.round(e.time/dt))>.22);
      let eventCursor=-1,productionCursor=-1,last=0;const productionEvents=isDJ&&analysis.percussion?.strong?(analysis.percussion.events||[]):[];
      for(let i=0;i<n;i++){
        const t=i*dt;while(eventCursor+1<events.length&&events[eventCursor+1].time<=t+1e-7)eventCursor++;
        while(productionCursor+1<productionEvents.length&&productionEvents[productionCursor+1].time<=t+1e-7)productionCursor++;
        const productionHit=productionEvents[productionCursor],productionActive=productionHit&&t-productionHit.time<.8;
        const mixLevel=clamp(levelAt(mix,i)),g=isDJ&&productionActive?Math.max(.78,gate?gate[i]:0):gate?gate[i]:1,bandLevel=clamp(levelAt(level,i));
        let value=0;
        if(isDrum){const e=events[eventCursor],age=e?t-e.time:99;value=e?e.strength*Math.exp(-Math.max(0,age)*7.5)*g:0;}
        else{
          // Local band energy is a proxy for level, not an isolated instrument stem.
          // A model-driven presence gate prevents already-playing parts leaking into later players.
          const direct=clamp(levelAt(levels[band]||mix,i));const fretted=['acousticGuitar','electricGuitar','bassGuitar','ukulele','banjo','mandolin','sitar'].includes(role.id);const harmonic=solo?(fretted?mixLevel*.15+direct*.85:mixLevel*.52+bandLevel*.22+direct*.26):profile?bandLevel*(melodicCount<=2?(fretted?.58:.75):.88)+direct*(melodicCount<=2?(fretted?.42:.25):.12):isDJ?mixLevel*.75+bandLevel*.25:voices.has(role.id)?bandLevel*.83+clamp(levelAt(levels.high,i))*.17:bandLevel*.88+mixLevel*.12;
          value=harmonic*g;if(mixLevel<.018)value=0;
        }
        last+=(value-last)*(value>last?(isDrum?.90:.82):(isDrum?.23:.22));amp[i]=clamp(last);
      }
      let entrance=Infinity;
      if(isDrum){if(events.length)entrance=events[0].time;}
      else{
        // Localize the first sustained audible model evidence. Choose an actual attack when
        // one occurs near the evidence transition; otherwise use the sustained level onset.
        for(let i=0;i<n;i++)if(amp[i]>.085&&(i+5>=n||amp[Math.min(n-1,i+5)]>.065)){
          const at=i*dt,candidate=events.find(e=>e.time>=at-.035&&e.time<=at+.24&&e.strength>=.22);
          entrance=candidate?.time??at;break;
        }
      }
      // Four pose levels are calibrated to each part's actual dynamic range, never to the
      // volume of unrelated instruments. Constant compressed signals remain medium rather
      // than being forced into dramatic loud poses. A little hysteresis prevents chatter.
      const active=Array.from(amp).filter(v=>v>.075),q20=quantile(active,.20),q80=quantile(active,.80),spread=q80-q20;
      let soft=.34,loud=.66;
      if(!isDrum&&active.length>16){if(spread>.10){soft=clamp(quantile(active,.34),.20,.55);loud=clamp(quantile(active,.74),soft+.10,.90);}else if(q80>.60){soft=.34;loud=Math.min(.98,q80+.075);}}
      const poseLevels=new Uint8Array(n);let prevLevel=0;
      for(let i=0;i<n;i++){const a=amp[i],gap=.032;let lv=a<.065?0:a<soft?1:a<loud?2:3;if(lv<prevLevel&&a>=[.0,.065-gap,soft-gap,loud-gap][prevLevel])lv=prevLevel;if(lv>prevLevel&&prevLevel>0&&a<[0,.065+gap,soft+gap,loud+gap][lv])lv=prevLevel;poseLevels[i]=lv;prevLevel=lv;}
      byRole[role.id]={amp,events,entrance,poseLevels,soft,loud};
    }
    return {byRole,beats:allBeats,dt,duration:analysis.duration};
  }
  function performanceState(timeline,role,t){
    const part=timeline?.byRole[role.id];if(!part)return {entered:false,energy:0,pulse:0,level:0,entrance:Infinity};
    const entered=t>=part.entrance-1e-6,i=clamp(Math.floor(t/timeline.dt),0,part.amp.length-1),f=clamp(t/timeline.dt-i),energy=entered?clamp(part.amp[i]*(1-f)+(part.amp[i+1]??part.amp[i])*f):0;
    const j=indexAt(part.events,t),event=part.events[j],next=part.events[j+1],age=event?Math.max(0,t-event.time):99;
    const beats=timeline.beats||[],beatTime=recent(beats,t),beatIndex=Math.max(0,beats.indexOf(beatTime)),beatPulse=beatTime>=0&&energy>.065?Math.exp(-(t-beatTime)*11):0;
    const drum=drumRoles.has(role.id);
    const pulse=entered&&event?clamp(Math.exp(-age*(drum?17:12))*event.strength*(drum?1:Math.min(1,energy*2.2))):0;
    const windup=entered&&next&&(energy>.025||drum)?clamp(1-(next.time-t)/.085)*next.strength:0;
    return {entered,entrance:part.entrance,energy,level:entered?Math.max(part.poseLevels?.[i]||0,drum?levelState(pulse):0):0,pulse,windup,beatIndex,beatPulse,eventIndex:j,hitKind:event?.type,nextKind:next?.type};
  }
  // Backward-compatible helper for standalone tests / manual callers.
  function bandPulse(analysis,t,role,activity=1){const p=performanceState(performanceTimeline(analysis,null,[role]),role,t);return {...p,energy:p.energy*activity,pulse:p.pulse*activity};}
  let classifierPromise=null;
  async function getClassifier(){
    if(!classifierPromise)classifierPromise=(async()=>{
      // The 1.4 runtime requires relaxed SIMD even on engines that only support standard SIMD.
      // 0.10.32 includes both standard SIMD and scalar builds, and uses the same YAMNet model.
      const base='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@0.10.32';
      const mod=await import(base+'/audio_bundle.mjs');
      const resolver=mod.FilesetResolver||globalThis.FilesetResolver;
      const files=await resolver.forAudioTasks(base+'/wasm');
      const options={baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite',delegate:'CPU'},maxResults:521,scoreThreshold:.002};
      try{return await mod.AudioClassifier.createFromOptions(files,options);}
      catch(error){
        if(files.wasmBinaryPath.includes('nosimd'))throw error;
        return await mod.AudioClassifier.createFromOptions({wasmLoaderPath:base+'/wasm/audio_wasm_nosimd_internal.js',wasmBinaryPath:base+'/wasm/audio_wasm_nosimd_internal.wasm'},options);
      }
    })().catch(e=>{classifierPromise=null;throw e;});
    return classifierPromise;
  }
  async function classify(pcm,progress=()=>{},cancel=()=>false){
    const model=await getClassifier();if(cancel())throw new Error('Cancelled');
    // Half-window stride improves the timing of entrances without changing the non-overlap
    // evidence used for lineup decisions. Each score belongs to the center of its audio window.
    const windows=[],summaryWindows=[],size=15600,stride=7800;
    for(let offset=0;offset<pcm.length;offset+=stride){
      if(cancel())throw new Error('Cancelled');
      const segment=new Float32Array(size);segment.set(pcm.subarray(offset,offset+size));
      const entries=await model.classify(segment,16000),scores=scoresForCategories(entries.flatMap(entry=>(entry.classifications||[]).flatMap(x=>x.categories||[])));
      const w={time:Math.min(pcm.length,offset+size*.5)/16000,scores};windows.push(w);if(offset%size===0)summaryWindows.push(w);
      progress(Math.min(1,(offset+stride)/pcm.length));await new Promise(r=>setTimeout(r,0));
    }
    return {lineup:summarize(summaryWindows),windows,summaryWindows};
  }
  function summarize(windows){
    // Instruments can be only briefly exposed in a full mix. Combine repeated-window evidence
    // with a strong isolated peak rather than averaging a quiet instrument out of existence.
    const raw=roles.map(r=>{const vals=windows.map(w=>w.scores[r.id]||0),sorted=[...vals].sort((a,b)=>b-a),top=sorted.slice(0,Math.max(1,Math.ceil(sorted.length*.18)));const avg=top.reduce((a,b)=>a+b,0)/Math.max(1,top.length),peak=sorted[0]||0;return {id:r.id,score:Math.max(avg,peak*.45),peak,count:vals.filter(x=>x>=.016).length};});
    const strongest=Math.max(0,...raw.map(x=>x.score)),threshold=Math.max(.019,strongest*.08);let chosen=raw.filter(x=>x.score>=threshold&&(x.count>=2||x.peak>=.12));
    if(!chosen.length){chosen=raw.filter(x=>x.count>=3&&x.peak>=.02).sort((a,b)=>b.score-a.score).slice(0,3);}
    for(const [generic,more] of specificFamilies){const g=chosen.find(x=>x.id===generic);if(g&&chosen.some(x=>more.includes(x.id)&&x.score>=g.score*.45))chosen=chosen.filter(x=>x.id!==generic);}
    return chosen.sort((a,b)=>b.score-a.score).slice(0,16);
  }
  const isElectronicGenre=genre=>/electronic|dance|house|techno|trance|dubstep|drum.?and.?bass|drum.?&.?bass|hardstyle|edm|electro|future bass|trap|ambient|breakbeat|garage|hard dance/i.test(String(genre));
  function evidence(windows,id,cutoff=.016){
    const vals=windows.map(w=>w.scores[id]||0),sorted=vals.slice().sort((a,b)=>b-a),n=Math.max(1,Math.ceil(vals.length*.18)),peak=sorted[0]||0;
    return {peak,mean:sorted.slice(0,n).reduce((a,b)=>a+b,0)/n,count:vals.filter(v=>v>=cutoff).length};
  }
  // DJ is a visual representation of electronic production, not a claim about the actual performer.
  // Genre acts as a prior, while genre scores, sampled/synthesized sounds and rhythm corroborate it.
  function electronicContext(result,analysis,genre){
    const w=result?.summaryWindows||result?.windows||[],e=evidence(w,'$electronic'),ac=evidence(w,'$acoustic'),s=evidence(w,'synth'),m=evidence(w,'drumMachine'),dj=evidence(w,'dj'),music=evidence(w,'$music'),synthetic=evidence(w,'$syntheticVoice'),tagged=isElectronicGenre(genre),rhythmic=!!analysis?.percussion?.strong;
    const modelElectronic=e.count>=2&&e.peak>=.060&&(e.mean>=.035||(rhythmic&&e.mean>=.025))&&(e.mean>=ac.mean*.85||s.peak>=.07||m.peak>=.07);
    const production=s.count>=2&&s.peak>=.045||m.count>=2&&m.peak>=.035||synthetic.count>=2&&synthetic.peak>=.045||dj.peak>=.065;
    const corroborated=e.count>=2&&e.peak>=.025||production||(rhythmic&&music.peak>=.2)||(!w.length&&rhythmic);
    const inferredProduction=production&&e.peak>=.040&&e.mean>=Math.max(.018,ac.mean*.9);
    return {active:modelElectronic||(tagged&&corroborated)||inferredProduction,tagged,modelElectronic,production,rhythmic};
  }
  function fuseScene(result,analysis,genre=''){
    let lineup=(result?.lineup||[]).slice();
    const summaryW=result?.summaryWindows||result?.windows||[],piano=lineup.find(x=>x.id==='piano'),electric=lineup.find(x=>x.id==='electricPiano');
    if(piano&&electric&&summaryW.length){const a=summaryW.map(w=>(w.scores.piano||0)>=.016),b=summaryW.map(w=>(w.scores.electricPiano||0)>=.016),overlap=a.filter((v,i)=>v&&b[i]).length/Math.max(1,Math.min(a.filter(Boolean).length,b.filter(Boolean).length));
      // Two overlapping keyboard classifications often describe the same sampled or acoustic instrument.
      if(overlap>.58||/classical|solo piano/i.test(String(genre))){const chooseAcoustic=/classical|solo piano/i.test(String(genre))||piano.score>electric.score*1.18;lineup=lineup.filter(x=>x.id!==(chooseAcoustic?'electricPiano':'piano'));}
    }const windows=result?.windows||[],summary=result?.summaryWindows||windows,ctx=electronicContext(result,analysis,genre);
    if(!ctx.active)return fusePercussion({...result,lineup,windows},analysis,genre);
    const specific=new Set(['ukulele','banjo','mandolin','sitar','choir','harp','accordion','harmonica','bagpipes','didgeridoo','timpani','mallets','uprightBass','strings','violin','cello','horn','brass','woodwind','trumpet','trombone','saxophone','clarinet','flute']);
    const electro=new Set(['synth','pad','dj']);
    const percussion=new Set(['drums','drumMachine','percussion','timpani','mallets']);
    lineup=lineup.filter(r=>{
      if(electro.has(r.id))return false; // one DJ booth represents the synth/sample parts, not two imaginary players
      if(r.id==='vocal'){const v=evidence(summary,'$humanVocal',.02);return v.count>=2&&v.peak>=.035||v.peak>=.14;}
      if(r.id==='drumMachine')return true;
      const strict=specific.has(r.id),percussive=percussion.has(r.id),ev=evidence(summary,r.id,strict ? .045 : .028);
      // Rare acoustic instruments need repeated, stronger evidence in a produced electronic mix.
      // A high single-window outlier is insufficient. Real instruments with sustained evidence remain.
      if(strict)return ev.count>=2&&(ev.mean>=.050||ev.peak>=.18);
      if(percussive)return ev.count>=2&&(ev.mean>=.045||ev.peak>=.14);
      return ev.count>=2&&(ev.mean>=.030||ev.peak>=.12);
    });
    const existingDJ=(result?.lineup||[]).find(x=>x.id==='dj');
    lineup.unshift({id:'dj',score:existingDJ?.score??null,source:'electronic',context:ctx.tagged?'Catalog genre + audio evidence':'Audio genre / production evidence'});
    // In electronic context, recovered rhythmic percussion is rendered as a drum machine;
    // well-supported acoustic drums and other percussion are still retained by the rule above.
    return fusePercussion({...result,lineup,windows},analysis,ctx.active?'Electronic':genre);
  }
  function fusePercussion(result,analysis,genre=''){
    const original=result?.lineup||[],windows=result?.windows||[];
    const p=analysis?.percussion;
    if(!p?.strong||original.some(r=>['drums','drumMachine','timpani'].includes(r.id)))return result||{lineup:original,windows};
    // Genre can select an appropriate illustration only after percussion has been independently established.
    const electronic=isElectronicGenre(genre)||/hip.?hop|rap|lo.?fi/i.test(String(genre));
    const weakMachine=(result?.summaryWindows||windows).some(w=>(w.scores?.drumMachine||0)>=.012);
    const id=electronic||weakMachine?'drumMachine':'drums';
    return {...(result||{}),windows,lineup:[...original,{id,score:null,source:'rhythm',rhythmConfidence:p.confidence}]};
  }
  function roleActivity(result,id,t){if(!result||!result.windows.length||result.lineup.some(x=>x.id===id&&['rhythm','electronic'].includes(x.source)))return 1;const frames=result.windows,key=id==='vocal'&&result.lineup.some(x=>x.source==='electronic')?'$humanVocal':id;let best=0;for(const f of frames)if(Math.abs(f.time-t)<1.1)best=Math.max(best,f.scores[key]||0);const strength=key==='$humanVocal'?Math.max(.025,evidence(frames,key).mean):result.lineup.find(x=>x.id===id)?.score||.14;return clamp(best/Math.max(.025,strength*1.6),.05,1);}
  return {roles,byId,mono16,analyze,demoPulse,bandPulse,classify,warmModel:getClassifier,summarize,scoresForCategories,electronicContext,fuseScene,fusePercussion,roleActivity,performanceTimeline,performanceState,polishBeatAnalysis,levelState,clamp};
})();

/* Recognizable hand-inked musician poses, rendered on a responsive canvas. */
const SketchStage=(()=>{
  const INK='#dce5d8',SOFT='#91aaa1',DARK='#10202a',GREEN='#8ee7cc',GOLD='#e4d1a0';
  let ctx,seed=0,energy=0,accent=INK,effort=0,groove=0,strike=-1,hitKind=null,nextKind=null,prep=0,resting=true;
  const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296-.5;};
  function path(pts,color=INK,w=1.45,fill=null,closed=false){
    if(!pts.length)return;
    ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=w;ctx.strokeStyle=color;ctx.beginPath();
    pts.forEach(([x,y],i)=>{x+=rand()*.6;y+=rand()*.6;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});if(closed)ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill();}ctx.stroke();
    if(w>1.1){ctx.globalAlpha*=.33;ctx.lineWidth=.6;ctx.beginPath();pts.forEach(([x,y],i)=>{x+=rand()*1.2;y+=rand()*1.2;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});if(closed)ctx.closePath();ctx.stroke();ctx.globalAlpha/=.33;}
  }
  function line(x1,y1,x2,y2,color=INK,w=1.45){path([[x1,y1],[x2,y2]],color,w);}
  function ellipse(x,y,rx,ry,color=INK,w=1.4,fill=null,rot=0){ctx.beginPath();ctx.ellipse(x+rand()*.4,y+rand()*.4,rx,ry,rot+rand()*.025,0,Math.PI*2);ctx.lineWidth=w;ctx.strokeStyle=color;if(fill){ctx.fillStyle=fill;ctx.fill();}ctx.stroke();}
  function rect(x,y,w,h,col=INK,fill=null,lw=1.3){path([[x,y],[x+w,y+.2],[x+w,y+h],[x,y+h-.2]],col,lw,fill,true);}
  function bez(x,y,cp1x,cp1y,cp2x,cp2y,endx,endy,col=INK,w=1.5){ctx.beginPath();ctx.moveTo(x,y);ctx.bezierCurveTo(cp1x,cp1y,cp2x,cp2y,endx,endy);ctx.strokeStyle=col;ctx.lineWidth=w;ctx.stroke();}
  function hatch(x,y,w,h,spacing=5,col=SOFT){for(let i=0;i<w+h;i+=spacing){const a=Math.max(0,i-h),b=Math.min(w,i);line(x+a,y+h-(i-a),x+b,y+h-(i-b),col,.5);}}
  function head(x,y,mouth=false){ellipse(x,y,7.5,9.5,INK,1.4,DARK,-.07);path([[x-7,y-3],[x-8,y-9],[x-3,y-12],[x+4,y-11],[x+7,y-7]],INK,1.5);line(x+2,y-1,x+3.3,y-.9,INK,1.35);if(mouth){if(resting)line(x+4,y+3,x+7,y+3,SOFT,.9);else ellipse(x+5,y+3,1.1+effort*.8,Math.max(.7,energy*3.6),energy>.33?GREEN:INK,1);}}
  function standing(opts={}){
    const x=opts.x||0,b=(opts.bob||0)-groove*(1.1+effort*1.05),hx=x-2+(opts.lean||0)+(resting?0:energy*effort*.8); 
    head(hx,-108+b,opts.mouth);path([[hx-1,-98+b],[x-11,-91+b],[x-8,-57+b],[x+8,-57+b],[x+11,-91+b],[hx-1,-98+b]],INK,1.4,DARK);hatch(x-7,-88+b,14,24,6, '#506a62');
    path([[x-5,-57+b],[x-9-effort*1.4,-32+groove*2],[x-12-effort*.6,-7],[x-20-effort*.6,-7]],INK,1.65);
    path([[x+5,-57+b],[x+12+effort*1.4,-33+groove*2],[x+12+effort*.6,-7],[x+21+effort*.6,-7]],INK,1.65);
    return {x,y:-89+b,headX:hx,headY:-108+b};
  }
  function seated(x=-4,b=0,mouth=false){b-=groove*(1+effort*.65);head(x,-104+b,mouth);path([[x,-94+b],[x-9,-88+b],[x-6,-58+b],[x+8,-58+b],[x+10,-88+b],[x,-94+b]],INK,1.45,DARK);hatch(x-5,-86+b,12,22,5,'#4e675f');path([[x-5,-59+b],[x+15,-53],[x+14,-13],[x+21,-13]],INK,1.55);path([[x+4,-57],[x+23,-43],[x+28,-10],[x+35,-10]],INK,1.55);line(x-15,-53,x+11,-53,SOFT,1.5);line(x-11,-53,x-11,-7,SOFT,1);return {x,y:-86+b,headX:x,headY:-104+b};}
  function arm(p,toX,toY,back=false,bend=0){const sx=p.x+(back?-9:9),sy=p.y+2,ex=(sx+toX)/2+(back?-7:5),ey=(sy+toY)/2+8+bend;path([[sx,sy],[ex,ey],[toX,toY]],INK,1.6);}
  function guitar(kind,pulse){
    const p=standing({bob:-pulse*(1+effort*.9),lean:groove*effort*2.4}),ac=kind==='acousticGuitar'||kind==='ukulele'||kind==='banjo'||kind==='mandolin'||kind==='sitar',bass=kind==='bassGuitar',uk=kind==='ukulele',banjo=kind==='banjo',sitar=kind==='sitar';
    const bodyX=6,bodyY=-58,ang=-.65,len=bass?61:uk?34:sitar?60:49,neckX=bodyX+Math.cos(ang)*len,neckY=bodyY+Math.sin(ang)*len;
    line(-8,-94,bodyX+4,bodyY-10,SOFT,1);
    ctx.save();ctx.translate(bodyX,bodyY);ctx.rotate(ang);
    if(banjo){ellipse(0,0,14,14,INK,1.5,DARK);ellipse(0,0,9.5,9.5,SOFT,.8);}
    else if(ac){ellipse(-4,3,17,13,INK,1.5,DARK);ellipse(6,-3,12,9,INK,1.3,DARK);ellipse(4,0,4,4,SOFT,.8);hatch(-14,1,15,8,4,'#547268');}
    else{path([[-16,-9],[-6,-13],[4,-8],[10,-12],[15,-5],[9,3],[14,10],[1,12],[-13,8],[-18,1]],INK,1.5,DARK,true);rect(-1,-3,7,6,SOFT,null,.7);rect(-10,-5,4,10,SOFT,null,.7);}
    rect(9,-3.2,len-6,6.4,INK,DARK,.9);for(let i=16;i<len;i+=5)line(i,-3,i,3,SOFT,.6);for(let i=-2;i<=2;i+=2)line(5,i,len+8,i,SOFT,.55);path([[len-2,-4],[len+8,-5],[len+11,5],[len-2,4]],INK,.9,DARK,true);ctx.restore();
    const reach=resting?0:(strike%3-1)*effort*3;arm(p,neckX-5+reach,neckY+1+reach*.7,true);const stroke=resting?-2:(pulse*1.9-.65)*(2+effort*5.2);arm(p,bodyX+3,bodyY+stroke-prep*(3+effort*2),false,resting?0:-effort*1.2);
    if(!resting&&pulse>.32){line(bodyX-7,bodyY-15,bodyX-11-effort,bodyY-17-effort*2,GREEN,.8);if(effort>2)line(bodyX-2,bodyY-17,bodyX-1,bodyY-22,GREEN,.65);}
  }
  function drums(kind,pulse){
    const p=seated(-4,-pulse*(1.1+effort*.4));const a=pulse>.16,force=resting?0:Math.min(1,pulse*1.45),backStrike=(hitKind==='hat'||hitKind==='snare'||hitKind==null&&strike%2===0),frontStrike=(hitKind==='kick'||hitKind==='snare'||hitKind==null&&strike%2!==0),lift=resting?0:prep*(3+effort*4);
    if(kind==='drumMachine'){rect(-31,-56,68,13,INK,DARK);for(let j=0;j<6;j++)for(let i=0;i<2;i++){rect(-26+j*10,-53+i*5,6,3,(!resting&&a&&j===((strike%6+6)%6)&&i===(backStrike?0:1)?GREEN:SOFT),null,.6);}line(-28,-43,-32,-7,SOFT);line(31,-43,35,-7,SOFT);const x=-23+((strike%6+6)%6)*9;arm(p,backStrike&&a?x:-10,-52-force*effort-lift*.45,true);arm(p,frontStrike&&a?x:14,-51-force*effort-lift*.45);return;}
    if(kind==='timpani'||kind==='percussion'){
      for(const [x,y,r] of [[-19,-44,15],[19,-52,17]]){ellipse(x,y,r,5,INK,1.4,DARK);path([[x-r,y],[x-r*.72,y+20],[x+r*.7,y+20],[x+r,y]],INK,1.4,DARK);line(x-8,y+20,x-9,-7,SOFT);line(x+8,y+20,x+9,-7,SOFT);}
      arm(p,-17,-45-(backStrike?lift+4-force*8:3),true);arm(p,17,-48-(frontStrike?lift+4-force*8:3));if(kind==='timpani'){line(-17,-45,-24,-64,INK,1);ellipse(-24,-64,2,2,INK,.8);line(17,-48,26,-66,INK,1);ellipse(26,-66,2,2,INK,.8);}return;
    }
    ellipse(0,-21,20,19,INK,1.5,DARK);ellipse(0,-21,15,14,SOFT,.8);line(-6,-24,6,-24,SOFT,.75);ellipse(-21,-54,13,5,INK,1.35,DARK);path([[-34,-54],[-32,-40],[-10,-40],[-8,-54]],INK,1.2,DARK);ellipse(16,-62,13,4,INK,1.2,DARK);path([[3,-62],[5,-49],[27,-49],[29,-62]],INK,1.2,DARK);
    for(const [x,y] of [[-35,-75],[37,-78]]){ellipse(x,y,15,3,INK,1.2,DARK);line(x,y,x,-9,SOFT,1);line(x,-12,x-7,-7,SOFT,1);line(x,-12,x+7,-7,SOFT,1);}
    const ly=resting?-67:-69-lift*(backStrike?1:0)+force*(backStrike?14+effort*1.5:0),ry=resting?-69:-71-lift*(frontStrike?1:0)+force*(frontStrike?12+effort*1.5:0);const lx=hitKind==='hat'&&a?-35:-20,rx=hitKind==='hat'&&a?33:19;arm(p,lx,ly,true);arm(p,rx,ry);line(lx,ly,lx-7,ly-12+force*(backStrike?9:0),INK,1.2);line(rx,ry,rx+9,ry-10+force*(frontStrike?8:0),INK,1.2);if(a&&hitKind==='kick'){ellipse(0,-21,14+force*2,13+force*2,GREEN,.9);line(8,-9,15,-5+force*2,GREEN,1);}if(a&&hitKind==='hat'&&effort>1){ellipse(-35,-75,15+force*2,3,GREEN,.9);}
  }
  function dj(pulse,t,beatIndex=0){
    const p=standing({bob:-pulse*(1+effort),lean:groove*effort*1.8});
    // Headphones, two decks, the crossfader and lit mixer meters are distinct from the drum machine.
    bez(p.headX-8,p.headY-1,p.headX-12,p.headY-18,p.headX+11,p.headY-19,p.headX+8,p.headY-1,GOLD,1.6);
    rect(p.headX-10,p.headY-3,4,8,GOLD,DARK,1);rect(p.headX+6,p.headY-3,4,8,GOLD,DARK,1);
    path([[-40,-63],[-35,-77],[35,-77],[40,-63],[40,-49],[-40,-49]],INK,1.6,DARK,true);
    line(-40,-63,40,-63,INK,.9);rect(-35,-74,27,10,SOFT,null,.7);rect(8,-74,27,10,SOFT,null,.7);
    for(const [x,dir] of [[-22,1],[22,-1]]){
      ellipse(x,-69,10.2,5.2,GOLD,1.35,DARK);ellipse(x,-69,7,3.5,SOFT,.75);ellipse(x,-69,2.1,1.15,GREEN,1);
      const a=t*2.2*dir;line(x+Math.cos(a)*3,-69+Math.sin(a)*1.5,x+Math.cos(a)*8,-69+Math.sin(a)*4,GREEN,.85);
      line(x+11,-75,x+9,-72,INK,.7);
    }
    rect(-6,-75,12,11,SOFT,null,.7);for(let j=0;j<3;j++){const x=-3+j*3;line(x,-73,x,-66,SOFT,.6);line(x-1,-70+Math.sin(t*4+j)*2*pulse,x+1,-70+Math.sin(t*4+j)*2*pulse,GREEN,.9);}
    for(let i=0;i<6;i++){const x=-5+i*2;rect(x,-60,1.2,4,energy>.15&&i<Math.ceil(energy*6)?GREEN:SOFT,null,.65);}
    line(-15,-55,15,-55,SOFT,.7);line(-2+Math.sin(t*1.7)*pulse*8,-57,-2+Math.sin(t*1.7)*pulse*8,-53,GOLD,1.5);
    line(-35,-49,-36,-7,INK,1.2);line(35,-49,36,-7,INK,1.2);line(-36,-13,36,-13,SOFT,.8);hatch(-37,-47,74,5,7,'#4e675f');
    const switchHand=beatIndex%2===0;
    const reach=(resting?0:effort*(pulse*2.5+groove));arm(p,switchHand?-22-reach:-4,-70-reach*.6+prep*2,true);arm(p,switchHand?3:22+reach,-70+reach*.6-prep*2);if(!resting&&effort>2&&pulse>.35){line(26,-85,31,-91,GREEN,.9);line(-28,-85,-33,-91,GREEN,.9);}
  }
  function keys(kind,pulse){
    const p=seated(-16,-pulse*(.8+effort*.65)),grand=kind==='piano';
    if(grand){path([[-6,-66],[33,-66],[41,-61],[34,-48],[-6,-48]],INK,1.55,DARK,true);path([[7,-68],[39,-84],[44,-83],[37,-67]],SOFT,1.0,null,false);line(31,-68,37,-83,SOFT,.8);}
    else{path([[-12,-66],[37,-66],[40,-54],[-13,-54]],INK,1.4,DARK,true);if(kind==='synth'){for(let i=0;i<4;i++)ellipse(13+i*5,-63,1.2,1.2,GREEN,.7);}}
    rect(-8,-59,44,7,INK,'#26362f',1.0);for(let i=-4;i<34;i+=4){line(i,-58,i,-53,SOFT,.6);if(i%3===0)rect(i,-58,2,3,SOFT,DARK,.6);}
    line(-7,-51,-13,-7,INK,1.2);line(31,-51,38,-7,INK,1.2);const pos=resting?0:((strike%5+5)%5-2)*effort*1.8,press=resting?-3:pulse*(2+effort*1.4)-prep*3;arm(p,6+pos,-60+press,true);arm(p,20-pos*.6,-60+press*(strike%2===0?.55:1));if(!resting&&pulse>.16){rect(4+pos,-59,3,6,GREEN,GREEN,.6);if(effort>1)rect(18-pos*.6,-59,3,6,GREEN,GREEN,.6);}
  }
  function vocal(kind,pulse){const p=standing({mouth:true,bob:-pulse*effort,lean:resting?0:effort*(1.5+groove)});const micX=15,micY=-104;
    line(24,-91,24,-7,SOFT,1.5);line(24,-9,16,-7,SOFT,1);line(24,-9,32,-7,SOFT,1);line(24,-91,micX,micY,SOFT,1.3);ellipse(micX,micY,3,4.5,INK,1.15,DARK,.7);arm(p,resting?8:micX-5,resting?-75:micY+5);arm(p,resting?-14:-18-effort*4,-72-(resting?0:energy*effort*7+groove*4),true,effort*-2);
    if(kind==='choir'){ctx.save();ctx.globalAlpha=.5;head(-29,-113,true);path([[-37,-103],[-35,-65],[-22,-65],[-22,-103]],SOFT,1.0,null,false);head(29,-115,true);path([[22,-105],[23,-68],[36,-68],[36,-105]],SOFT,1.0);ctx.restore();}
  }
  function brass(kind,pulse){
    const p=standing({bob:-pulse*effort*1.1,lean:groove*effort*1.6,mouth:true}),mouthX=5,mouthY=-103,dx=kind==='trombone'?42:28;
    if(kind==='saxophone'||kind==='clarinet'||kind==='woodwind'||kind==='didgeridoo'||kind==='flute'){
      if(kind==='flute'){line(mouthX,mouthY,40,mouthY+2,INK,3);for(let i=10;i<37;i+=5)ellipse(i,mouthY+1,1.2,1.2,SOFT,.6);arm(p,17,mouthY+1,true);arm(p,31,mouthY+1+(resting?0:(pulse-.35)*(1+effort*1.5)));return;}
      if(kind==='clarinet'||kind==='woodwind'){path([[mouthX,mouthY],[19,-80],[25,-54]],INK,3);for(let i=0;i<6;i++)ellipse(9+i*2.6,-97+i*6,1.3,1.3,SOFT,.7);path([[22,-57],[29,-52],[25,-51]],INK,1.1);arm(p,15,-86,true);arm(p,20,-69+(resting?0:(pulse-.35)*(2+effort*2)));return;}
      if(kind==='didgeridoo'){path([[mouthX,mouthY],[27,-56],[40,-11]],INK,5);line(37,-13,43,-15,SOFT,2);arm(p,15,-84,true);arm(p,23,-65);return;}
      // Alto sax: bent neck, long curved tube and up-facing bell.
      path([[mouthX,mouthY],[16,-94],[13,-74],[13,-55],[18,-47],[28,-48],[33,-60]],GOLD,3.6);ellipse(33,-61,5,3,GOLD,1.25,DARK,-.35);for(let i=0;i<5;i++)ellipse(14,-83+i*5,1.15,1.15,INK,.6);arm(p,15,-83,true);arm(p,14,-66+(resting?0:(pulse-.35)*(2+effort*2.5)));return;
    }
    if(kind==='horn'){ellipse(19,-83,14,13,GOLD,2.1);ellipse(19,-83,8,7,GOLD,1.2);path([[mouthX,mouthY],[12,-95],[12,-84],[33,-83],[42,-75],[42,-91],[33,-83]],GOLD,1.9,null,true);arm(p,18,-81,true);arm(p,36,-83);return;}
    if(kind==='trombone'){const slide=38+(resting?0:pulse*(4+effort*4));path([[mouthX,mouthY],[slide,-103],[slide,-92],[13,-92],[13,-99]],GOLD,2.0);path([[20,-104],[34,-104],[42,-111],[42,-96],[34,-104]],GOLD,1.25,DARK,true);arm(p,15,-99,true);arm(p,slide-4,-93);return;}
    path([[mouthX,mouthY],[10,mouthY],[13,-93],[29,-93],[30,-99]],GOLD,2.4);path([[8,-102],[30,-103],[41,-111],[41,-94],[30,-102]],GOLD,1.8,DARK,true);
    for(let i=0;i<3;i++){line(15+i*4,-104,15+i*4,-96,GOLD,1.2);line(13+i*4,-105,17+i*4,-105,GOLD,.9);}
    arm(p,16,-100,true);arm(p,22,-103+(resting?2:(pulse-.38)*(2+effort*1.4)));if(!resting&&effort>2&&pulse>.3){line(43,-105,47,-107,GREEN,.8);line(43,-100,48,-99,GREEN,.8);}
  }
  function strings(kind,pulse){
    if(kind==='violin'||kind==='strings'){
      const p=standing({bob:-pulse*1.2});ctx.save();ctx.translate(9,-88);ctx.rotate(-.30);ellipse(-4,0,11,7,GOLD,1.5,DARK);ellipse(5,0,8,5,GOLD,1.1,DARK);rect(8,-1.8,25,3.6,GOLD,DARK,.8);line(-8,0,35,0,SOFT,.6);ctx.restore();arm(p,32,-97,true);
      const bx=7+(resting?0:(pulse-.35)*(5+effort*7)+groove*effort*2);arm(p,bx,-78);line(bx-19,-101,bx+17,-62,INK,1.4);return;
    }
    const upright=kind==='uprightBass',p=upright?standing({x:-10,bob:-pulse}):seated(-14,-pulse);
    const x=8,y=-44,ry=upright?27:24,rx=upright?17:15;
    ellipse(x,y+8,rx,ry*.7,GOLD,1.5,DARK);ellipse(x,y-10,rx*.74,ry*.55,GOLD,1.4,DARK);path([[x-3,y-20],[x-3,-111],[x+1,-115],[x+6,-108],[x+5,y-20]],GOLD,1.2,DARK,true);line(x-1,-108,x-1,y+23,SOFT,.7);line(x+2,-108,x+2,y+23,SOFT,.7);line(x,y+ry*.9,x,-5,SOFT,1.1);arm(p,3,-86,true);arm(p,x+4,y-9+(resting?0:(pulse-.35)*(4+effort*5)));
    if(!upright){const bow=resting?0:(pulse-.35)*(5+effort*6);line(x-23+bow,y-13+bow*.35,x+28+bow,y-4+bow*.35,INK,1.3);}
  }
  function harp(pulse){const p=seated(-18,-pulse);path([[5,-9],[37,-9],[33,-114],[12,-112],[7,-93],[29,-66],[5,-9]],GOLD,1.65,DARK,true);for(let i=0;i<10;i++){const x=12+i*1.9;line(x,-102+i*3,x,-10,SOFT,.6);}arm(p,18,-69+(resting?0:pulse*(3+effort*4)),true);arm(p,23,-51-(resting?0:pulse*(3+effort*4)));}
  function other(kind,pulse){
    if(kind==='mallets'){const p=standing(),x=-34,y=-43;path([[x,y],[38,y],[29,y+13],[-28,y+13]],INK,1.4,DARK,true);for(let i=0;i<10;i++)rect(x+4+i*6.6,y+2,5,9,SOFT,null,.6);line(-27,y+13,-31,-6,SOFT);line(28,y+13,32,-6,SOFT);const left=y-14+(resting?0:pulse*(4+effort*3)-prep*effort*3),right=y-10+(resting?0:pulse*(3+effort*3)-prep*effort*3);arm(p,-15,left,true);arm(p,17,right);line(-15,left,-8,left+12,GOLD,1.1);line(17,right,13,right+10,GOLD,1.1);return;}
    if(kind==='accordion'){const p=standing({bob:-pulse});const w=16+(resting?0:pulse*(4+effort*5));rect(-17,-81,9,25,INK,DARK);rect(0,-82,w,27,GOLD,DARK);for(let i=2;i<w;i+=3)line(i,-81,i,-56,SOFT,.7);rect(w,-81,7,25,INK,DARK);arm(p,-11,-68,true);arm(p,w+6,-68);return;}
    if(kind==='harmonica'){const p=standing({mouth:true});rect(5,-106,12,5,GOLD,DARK);arm(p,8,-102,true);arm(p,16,-102+(resting?0:pulse*(1+effort*1.4)));return;}
    if(kind==='bagpipes'){const p=standing({mouth:true});ellipse(9,-78,18,12,GOLD,1.5,DARK);for(let j=0;j<3;j++)line(10+j*6,-85,9+j*7,-121-j*2,GOLD,1.8);path([[2,-101],[12,-97],[12,-88]],GOLD,2);arm(p,14,-82,true);arm(p,16,-71+(resting?0:pulse*(2+effort*2)));return;}
    guitar(kind,pulse);
  }
  function drawMusician(role,s,t,playing,index){
    energy=playing?Math.max(0,Math.min(1,s.energy||0)):0;let pulse=playing?Math.max(0,Math.min(1,s.pulse||0)):0;
    effort=playing?(s.level??(energy<.065?0:energy<.34?1:energy<.66?2:3)):0;resting=effort===0&&pulse<.06;groove=resting?0:Math.min(1,s.beatPulse||0);prep=resting?0:s.windup||0;strike=s.eventIndex??0;hitKind=s.hitKind;nextKind=s.nextKind;
    seed=(index+1)*31829;accent=effort>0?GREEN:INK;ctx.save();
    // These are articulated motion states: soft, medium, strong and a genuine rest.
    // The attack itself is not rounded to a fixed animation frame or musical metronome.
    const fade=s.entrance==null||!playing?1:Math.min(1,Math.max(.18,(t-s.entrance)/.17+.18));
    ctx.globalAlpha=fade*(resting?.75:.82+.18*Math.max(energy,pulse));
    const kind=role.kind;
    if(['vocal','choir'].includes(kind))vocal(kind,pulse);
    else if(['drums','drumMachine','percussion','timpani'].includes(kind))drums(kind,pulse);
    else if(kind==='dj')dj(pulse,t,s.beatIndex||0);
    else if(['piano','keys','organ','synth'].includes(kind))keys(kind,pulse);
    else if(['electricGuitar','acousticGuitar','bassGuitar','banjo','sitar','mandolin','ukulele'].includes(kind))guitar(kind,pulse);
    else if(['trumpet','trombone','horn','saxophone','clarinet','flute','woodwind','didgeridoo'].includes(kind))brass(kind,pulse);
    else if(['violin','strings','cello','uprightBass'].includes(kind))strings(kind,pulse);
    else if(kind==='harp')harp(pulse);
    else other(kind,pulse);
    // Accents appear only on real loud attacks, never on a silent player.
    if(effort>1&&pulse>.28){const x=31,y=-112;line(x,y,x+4+effort,y-2-effort,GREEN,.75);if(effort===3){line(x-2,y-5,x-1,y-11,GREEN,.8);line(x-9,y-5,x-12,y-9,GREEN,.75);}}
    ctx.restore();
  }
  function draw(canvas,roster,states,time,playing){
    const width=Math.max(1,canvas.clientWidth||600),compact=width<500,rowHeight=compact?138:156;
    const cols=Math.min(Math.max(1,roster.length),Math.max(1,Math.floor(width/(compact?94:110)))),rows=Math.max(1,Math.ceil(roster.length/cols)),height=Math.max(compact?178:228,rows*rowHeight+38),dpr=Math.min(compact?1.5:2,window.devicePixelRatio||1);
    if(Math.abs(canvas.clientHeight-height)>1)canvas.style.height=height+'px';
    if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);}
    ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
    if(!roster.length||states.every(s=>s.entered===false)){ctx.textAlign='center';ctx.font='500 14px system-ui';ctx.fillStyle='#82969d';ctx.fillText(roster.length?'Waiting for the first instrument…':'Waiting for an instrument lineup',width/2,height/2);return;}
    for(let row=0;row<rows;row++){
      const count=Math.min(cols,roster.length-row*cols),cell=Math.min(compact?125:150,width/count),y=(row+1)*rowHeight+7;
      // Fixed slots keep musicians from jumping sideways when the next one arrives.
      for(let col=0;col<count;col++){const i=row*cols+col,r=roster[i],s=states[i]||{pulse:0,energy:0},x=width/2+(col-(count-1)/2)*cell;if(s.entered===false)continue;
        ctx.save();ctx.translate(x,y);const scale=Math.min(compact?.94:1.06,cell/111);ctx.scale(scale,scale);
        seed=(i+11)*99;line(-38,-2,38,-2,'#334750',1);drawMusician(r,s,time,playing,i);
        // Three small dynamic-level strokes convey the same per-player level as the pose.
        const lv=playing?(s.level??0):0;for(let b=0;b<3;b++)line(-6+b*6,25,-6+b*6,25-(4+b*2),b<lv?GREEN:'#334750',1.5);
        ctx.restore();ctx.textAlign='center';ctx.font=(compact?'500 10.5px':'500 11.5px')+' system-ui';ctx.fillStyle=playing&&(s.level??0)>0?GREEN:'#a5b8b8';let label=r.label;while(label.length>2&&ctx.measureText(label).width>cell-8)label=label.slice(0,-2)+'…';ctx.fillText(label,x,y+14);
      }
    }
  }
  return {draw};
})();

(() => {
  const $=id=>document.getElementById(id),A=SketchAudio,Stage=SketchStage;
  const originals=JSON.parse($('band-demos').textContent),recordings=JSON.parse($('band-recordings')?.textContent||'[]'),demos=[...recordings,...originals],audio=$('band-audio'),canvas=$('band-canvas'),list=$('band-track-list'),search=$('band-search'),play=$('band-play'),seek=$('band-progress'),volume=$('band-volume'),wave=$('band-wave'),status=$('band-status'),edit=$('band-edit'),editOptions=$('band-role-options'),aiButton=$('band-analyze-demo');
  const progressBar=$('band-progressbar'),progressFill=$('band-progress-fill'),beatDots=[...$('band-beat-indicator').children];
  let current=null,mode='score',analysis=null,inference=null,performance=null,lastEntranceKey=null,roster=[],manualSet=new Set(),generation=0,objectUrl=null,bundledData=null,bundledRetry=false,dirty=true,lastFrame=-1,visible=true,loading=false,remoteAbort=null,discoverTracks=[],mediaBlob=null,blobRetry=false,remotePCM=null;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)'),compact=window.matchMedia('(max-width: 760px), (max-width: 930px) and (pointer: coarse)');
  const appleMobile=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const AudioCtor=window.AudioContext||window.webkitAudioContext;
  const mobileBuffered=!!AudioCtor&&(appleMobile||window.matchMedia('(pointer: coarse)').matches);
  const notice=$('band-play-notice'),player=$('sketch-band').querySelector('.band-performance');
  let waveValues=[];
  let ctx=null,gain=null,unlockPending=null,bufferMode=false,clip=null,clipDuration=0,clipOffset=0,clipStart=0,source=null;
  let mediaCanPlay=false,actuallyPlaying=false,clockSample=0,lastAdvance=0,playRequest=0,pendingSince=0,autoStarting=false;
  const clockNow=()=>window.performance.now();
  function playbackNotice(message=''){notice.hidden=!message;notice.textContent=message;play.classList.toggle('is-ready',!!message&&!play.disabled);}
  function revealPlayer(){if(!compact.matches)return;search.blur();const id=generation;requestAnimationFrame(()=>{if(ensureCurrent(id))player.scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'});});}
  // A track-selection tap creates/resumes a persistent audio session. The decoded preview is
  // scheduled in that already-unlocked session once the asynchronous analysis finishes.
  function unlockAudio(){
    if(!mobileBuffered)return;
    try{
      if(navigator.audioSession&&navigator.audioSession.type!=='playback')try{navigator.audioSession.type='playback';}catch{}
      if(!ctx||ctx.state==='closed'){
        ctx=new AudioCtor();gain=ctx.createGain();gain.gain.value=1;gain.connect(ctx.destination);
        ctx.addEventListener('statechange',()=>{
          if(bufferMode&&source&&ctx.state!=='running'){
            pausePlayback();playbackNotice('Playback interrupted — tap Play to resume.');
          }else syncPlayState();
        });
      }
      const needsUnlock=ctx.state!=='running';
      // Must happen synchronously inside the real click/tap, not after fetching a track.
      unlockPending=Promise.resolve(ctx.resume()).catch(()=>{});
      if(needsUnlock){
        // Older WebKit also requires a buffer source to start within the gesture.
        const primer=ctx.createBufferSource();primer.buffer=ctx.createBuffer(1,1,ctx.sampleRate);primer.connect(gain);primer.onended=()=>primer.disconnect();primer.start(0);
      }
    }catch(e){unlockPending=null;console.warn('Sketch Band audio session:',e);}
  }
  function durationNow(){return bufferMode?clipDuration:Number.isFinite(audio.duration)?audio.duration:(current?.duration||0);}
  function timeNow(){return bufferMode?Math.min(clipDuration,Math.max(0,clipOffset+(source&&ctx?Math.max(0,ctx.currentTime-clipStart):0))):(audio.currentTime||0);}
  function requestedPlayback(){return bufferMode?!!source:!audio.paused&&!audio.ended;}
  function detachSource(){if(!source)return;const old=source;source=null;old.onended=null;try{old.stop();}catch{}try{old.disconnect();}catch{}}
  function resetClock(){clockSample=timeNow();lastAdvance=0;pendingSince=0;autoStarting=false;actuallyPlaying=false;setPlayIcon(false);}
  function pausePlayback(){
    playRequest++;if(bufferMode){clipOffset=timeNow();detachSource();}audio.pause();mediaCanPlay=false;resetClock();dirty=true;render(true);
  }
  function clearPlayback(){
    pausePlayback();bufferMode=false;clip=null;clipDuration=0;clipOffset=0;clipStart=0;resetClock();
  }
  function setPlayIcon(playing){
    const label=playing?'Pause track':'Play track';
    if(play.getAttribute('aria-label')!==label){
      play.setAttribute('aria-label',label);$('band-play-icon').innerHTML=playing?'<path d="M7 5h4v14H7zm6 0h4v14h-4z"/>':'<path d="m8 5 12 7-12 7z"/>';
    }
    const state=playing?'playing':loading?'loading':autoStarting?'starting':'paused';if(player.dataset.playbackState!==state)player.dataset.playbackState=state;
    if(playing&&!notice.hidden)playbackNotice();
  }
  function syncPlayState(){
    const t=timeNow(),now=clockNow(),run=bufferMode?!!source&&ctx?.state==='running'&&t<clipDuration:mediaCanPlay&&!audio.paused&&!audio.ended&&audio.readyState>=2;
    if(run&&Math.abs(t-clockSample)>.0005){clockSample=t;lastAdvance=now;}
    else if(!run){clockSample=t;lastAdvance=0;}
    const advancing=!!(run&&lastAdvance&&now-lastAdvance<1250);
    if(advancing){autoStarting=false;pendingSince=0;}
    if(advancing!==actuallyPlaying){actuallyPlaying=advancing;dirty=true;}
    setPlayIcon(advancing);
    // A rejected, stalled or interrupted start must never leave a fake pause button.
    if(autoStarting&&pendingSince&&now-pendingSince>4500&&!advancing){
      pausePlayback();playbackNotice('Playback did not start — tap Play to retry.');
    }
  }
  function readyPlayback(autoplay=true){
    play.disabled=false;playbackNotice(autoplay?'Starting preview…':'Preview ready — tap Play to start the band.');
    if(autoplay)startPlayback(false);else syncPlayState();
  }

  const fmt=t=>{const v=Math.floor(Math.max(0,Number(t)||0));return Math.floor(v/60)+':'+String(v%60).padStart(2,'0');};
  const getBytes=b64=>Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  function setStatus(s,error=false){status.textContent=s;status.classList.toggle('error',error);}
  function setProgress(v){progressBar.hidden=v===null;if(v!==null)progressFill.style.width=Math.round(v*100)+'%';}
  function setBusy(v){loading=v;aiButton.disabled=v;aiButton.textContent=v?'Analyzing…':current?.kind==='audius'?'Retry instrument detection':'Test AI detection';}
  function updateTrackList(){
    const found=discoverTracks.length?discoverTracks:demos;
    $('band-library-title').textContent=discoverTracks.length?'Popular on Audius':'Starter recordings';
    list.replaceChildren();$('band-track-count').textContent=discoverTracks.length?'Live catalog':found.length+' track'+(found.length===1?'':'s');
    if(!found.length){const empty=document.createElement('div');empty.className='band-no-result';empty.textContent='No playable tracks.';list.append(empty);}
    for(const t of found){
      const b=document.createElement('button');b.type='button';b.className='band-track'+(current?.id===t.id?' active':'');b.setAttribute('aria-pressed',String(current?.id===t.id));
      const icon=document.createElement('span');icon.className='band-track-icon';icon.setAttribute('aria-hidden','true');icon.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5 12 8l-7 4.5z"/></svg>';
      const meta=document.createElement('span');meta.className='band-track-copy';const title=document.createElement('strong');title.textContent=t.title;const genre=document.createElement('small');genre.textContent=t.kind==='recording'||t.kind==='audius'?t.artist+' · '+t.genre:t.genre+' · Original demo';meta.append(title,genre);
      const duration=document.createElement('span');duration.className='band-track-duration';duration.textContent=fmt(t.kind==='audius'?Math.min(30,t.duration):t.duration);
      b.append(icon,meta,duration);b.addEventListener('click',()=>t.kind==='audius'?chooseCatalog(t):chooseDemo(t,true));list.append(b);
    }
  }
  function setSrc(blob){clearPlayback();mediaBlob=blob;blobRetry=false;if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(blob);bundledData=null;audio.src=objectUrl;audio.load();seek.value=0;lastFrame=-1;dirty=true;}
  function setBundledSrc(t){clearPlayback();mediaBlob=null;blobRetry=false;if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;bundledData=t.audio;bundledRetry=false;audio.src=t.audio;audio.load();seek.value=0;lastFrame=-1;dirty=true;}
  function setDecodedSrc(buf,seconds){
    if(!mobileBuffered){setSrc(encodeWav(buf,seconds));return;}
    clearPlayback();mediaBlob=null;bundledData=null;if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;
    audio.removeAttribute('src');audio.load();
    const length=Math.min(buf.length,Math.floor(buf.sampleRate*seconds));clipDuration=length/buf.sampleRate;
    // Retain only the chosen excerpt, not a longer decode or a redundant WAV copy.
    if(length===buf.length)clip=buf;
    else{
      try{clip=ctx?ctx.createBuffer(Math.min(buf.numberOfChannels,2),length,buf.sampleRate):new AudioBuffer({numberOfChannels:Math.min(buf.numberOfChannels,2),length,sampleRate:buf.sampleRate});for(let c=0;c<clip.numberOfChannels;c++)clip.copyToChannel(buf.getChannelData(c).subarray(0,length),c);}
      catch{clip=buf;}
    }
    bufferMode=true;clipOffset=0;seek.value=0;lastFrame=-1;resetClock();dirty=true;
  }
  function showCredit(t){const visible=t?.kind==='recording'||t?.kind==='audius';$('band-credits').hidden=!visible;if(visible){$('band-credit-text').textContent=t.kind==='audius'?t.title+' — '+t.artist+' · '+t.licenseName:t.credit;$('band-credit-source').href=t.source;$('band-credit-license').href=t.license;}}
  function startPlayback(fromGesture=false){
    if(!current||loading||play.disabled)return;
    const id=generation,request=++playRequest,valid=()=>ensureCurrent(id)&&request===playRequest;
    if(fromGesture&&mobileBuffered)unlockAudio();
    const failed=()=>{if(!valid())return;pausePlayback();playbackNotice('Preview ready — tap Play to start the band.');};
    if(bufferMode){
      // Preserve the exact audio-clock offset on retry or after a seek.
      clipOffset=timeNow();detachSource();if(clipOffset>=clipDuration-.012)clipOffset=0;
      resetClock();autoStarting=true;pendingSince=clockNow();setPlayIcon(false);
      const begin=()=>{
        if(!valid())return;if(!ctx||ctx.state!=='running'||!clip){failed();return;}
        try{
          const node=ctx.createBufferSource();node.buffer=clip;node.connect(gain);source=node;clipStart=ctx.currentTime;
          node.onended=()=>{if(source!==node)return;source=null;node.disconnect();clipOffset=clipDuration;resetClock();dirty=true;render(true);};
          node.start(0,clipOffset,clipDuration-clipOffset);syncPlayState();
        }catch(e){console.warn('Sketch Band buffered playback:',e);failed();}
      };
      if(ctx?.state==='running')begin();
      else if(unlockPending)Promise.race([unlockPending,new Promise(r=>setTimeout(r,2200))]).then(begin);
      else failed();
      return;
    }
    // Desktop/native fallback: wait for the media clock to advance, not merely for play().
    if(audio.ended)audio.currentTime=0;
    resetClock();autoStarting=true;pendingSince=clockNow();setPlayIcon(false);
    try{const pending=audio.play();if(pending)pending.then(()=>{if(valid())syncPlayState();}).catch(e=>{if(valid()&&e.name!=='AbortError')failed();});}
    catch(e){failed();}
  }
  function paintWave(values){waveValues=values;const count=compact.matches?Math.min(42,values.length):values.length;const samples=Array.from({length:count},(_,i)=>{let v=0;for(let k=Math.floor(i*values.length/count);k<Math.ceil((i+1)*values.length/count);k++)v=Math.max(v,values[k]||0);return v;});wave.replaceChildren();const max=Math.max(.01,...samples);samples.forEach(v=>{const i=document.createElement('i');i.style.height=(5+23*Math.pow(v/max,.65))+'px';wave.append(i);});}
  function refreshRoster(ids,estimated=false){
    roster=ids.map(id=>A.byId[id]).filter(Boolean);manualSet=new Set(ids);
    const temporalModel=mode==='inference'?inference:mode==='recording'?current?.activityModel:null;performance=mode==='score'?null:A.performanceTimeline(analysis,temporalModel,roster,mode==='recording');
    const entry=r=>mode==='score'?(current?.parts?.find(p=>p.role===r.id)?.events?.[0]?.[0]??Infinity):(performance?.byRole[r.id]?.entrance??Infinity);roster.sort((a,b)=>entry(a)-entry(b));lastEntranceKey=null;
    $('band-player-count').textContent='0';$('band-player-count').title=roster.length+' estimated or selected in total';const root=$('band-lineup');root.replaceChildren();
    for(const r of roster){const el=document.createElement('span');el.className='band-instrument'+(estimated?' estimate':'');el.dataset.instrument=r.id;el.hidden=true;el.textContent=r.label;if(estimated&&inference){const item=inference.lineup.find(x=>x.id===r.id);if(item?.source==='rhythm'){el.textContent=r.label+' · inferred';el.title='Rhythm inference: repeated broadband transients. Instrument type is an estimate, not an isolated stem.';el.classList.add('rhythm-inferred');}else if(item?.source==='electronic'){el.textContent=r.label+' · inferred';el.title=item.context+'; the DJ booth represents electronic production, not a confirmed live performer.';el.classList.add('rhythm-inferred');}else{const score=item?.score;el.title=score==null?'Manually selected':('Model evidence: '+Math.round(score*100)+'%');}}root.append(el);}
    canvas.setAttribute('aria-label','Sketch band with '+(roster.length?roster.map(x=>x.label).join(', '):'no identified instruments'));
    editOptions.querySelectorAll('input').forEach(x=>{x.checked=manualSet.has(x.value);});
    dirty=true;
  }
  function resetState(){generation++;clearPlayback();playbackNotice();remoteAbort?.abort();remoteAbort=null;remotePCM=null;setBusy(false);setProgress(null);analysis=null;inference=null;performance=null;lastEntranceKey=null;loading=false;}
  function chooseDemo(t,autoplay=false){
    if(autoplay)unlockAudio();
    const wasPlaying=requestedPlayback();resetState();current=t;const id=generation,isRecording=t.kind==='recording';mode=isRecording?'recording':'score';analysis=isRecording?t.analysis:null;
    aiButton.hidden=false;aiButton.textContent='Test AI detection';edit.hidden=true;edit.open=false;
    if(!mobileBuffered)setBundledSrc(t);else{audio.removeAttribute('src');audio.load();bufferMode=true;clipDuration=t.duration;}
    $('band-track-title').textContent=t.title;$('band-track-genre').textContent=isRecording?t.artist+' · '+t.genre:'Original demo · '+t.genre;
    $('band-bpm').textContent=isRecording?'≈'+String(analysis.bpm||t.bpm):t.bpm;$('band-duration').textContent=fmt(t.duration);
    refreshRoster(isRecording?t.roles:t.parts.map(p=>p.role),isRecording);paintWave(t.wave);
    const readyText=isRecording?'Credited instruments · estimated rhythm · ready to play':'Original score · exact note timing';
    showCredit(t);setStatus(readyText);updateTrackList();play.disabled=false;
    if(mobileBuffered){
      play.disabled=true;setBusy(true);playbackNotice('Preparing audio…');syncPlayState();
      (async()=>{try{
        const r=await fetch(t.audio);if(!r.ok)throw Error('Recording unavailable');const buf=await decode(await r.arrayBuffer());if(!ensureCurrent(id))return;
        setDecodedSrc(buf,Math.min(30,buf.duration));setBusy(false);setStatus(readyText);readyPlayback(autoplay||wasPlaying);
      }catch(e){if(!ensureCurrent(id))return;console.warn('Sketch Band starter audio:',e);setBundledSrc(t);setBusy(false);setStatus(readyText);readyPlayback(autoplay||wasPlaying);}})();
    }else if(autoplay||wasPlaying)startPlayback(true);
    if(autoplay)revealPlayer();
    render(true);
    // Rebuild the full spectral data locally from the licensed audio rather than publishing a large spectral payload.
    if(isRecording&&t.recomputeAnalysis&&!t.analysisRecomputed){const id=generation;(async()=>{try{const r=await fetch(t.audio);if(!r.ok)throw Error('Recording unavailable');const buf=await decode(await r.arrayBuffer());const rebuilt=A.analyze(A.mono16(buf));t.analysis=rebuilt;t.analysisRecomputed=true;if(ensureCurrent(id)&&current===t&&mode==='recording'&&!loading){analysis=rebuilt;$('band-bpm').textContent='≈'+String(analysis.bpm||t.bpm);refreshRoster(t.roles,true);dirty=true;render(true);}}catch(e){/* Existing rhythm and activity data remain usable. */}})();}
  }
  function encodeWav(buffer,seconds=30){
    const n=Math.min(buffer.length,Math.floor(buffer.sampleRate*seconds)),ch=Math.min(buffer.numberOfChannels,2),arr=new ArrayBuffer(44+n*ch*2),dv=new DataView(arr);
    function tag(off,s){for(let i=0;i<s.length;i++)dv.setUint8(off+i,s.charCodeAt(i));}
    tag(0,'RIFF');dv.setUint32(4,36+n*ch*2,true);tag(8,'WAVE');tag(12,'fmt ');dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,ch,true);dv.setUint32(24,buffer.sampleRate,true);dv.setUint32(28,buffer.sampleRate*ch*2,true);dv.setUint16(32,ch*2,true);dv.setUint16(34,16,true);tag(36,'data');dv.setUint32(40,n*ch*2,true);
    const channels=Array.from({length:ch},(_,i)=>buffer.getChannelData(i));let p=44;for(let i=0;i<n;i++)for(let c=0;c<ch;c++){const x=A.clamp(channels[c][i],-1,1);dv.setInt16(p,x<0?x*32768:x*32767,true);p+=2;}
    return new Blob([arr],{type:'audio/wav'});
  }
  async function decode(bytes){
    // Offline decoding does not require an unlocked hardware AudioContext on iOS.
    const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext,C=window.AudioContext||window.webkitAudioContext;
    if(!Offline&&!C)throw new Error('This browser does not support audio decoding.');
    const ctx=Offline?new Offline(1,1,44100):new C();
    try{return await new Promise((resolve,reject)=>{const task=ctx.decodeAudioData(bytes.slice(0),resolve,reject);if(task?.then)task.then(resolve,reject);});}
    finally{if(typeof ctx.close==='function')ctx.close().catch(()=>{});}
  }
  function ensureCurrent(id){return id===generation;}
  async function tryClassifier(pcm,id,preserveScore){
    setBusy(true);setProgress(.06);setStatus('Loading YAMNet model…');
    try{
      // A slow or blocked CDN should not leave a public demo stuck forever.
      let timeout,timedOut=false;const deadline=new Promise((_,reject)=>{timeout=setTimeout(()=>{timedOut=true;reject(new Error('Model load timed out'));},55000);});
      let result;
      try{result=await Promise.race([A.classify(pcm,p=>{if(ensureCurrent(id)&&!timedOut){setStatus('Recognizing instruments… '+Math.round(100*p)+'%');setProgress(.08+.92*p);}},()=>timedOut||!ensureCurrent(id)),deadline]);}finally{clearTimeout(timeout);}
      if(!ensureCurrent(id))return;
      result=A.fuseScene(result,analysis,current?.genre||'');inference=result;mode='inference';edit.hidden=false;aiButton.hidden=true;if(analysis)$('band-bpm').textContent=analysis.bpm?'≈'+String(analysis.bpm):'—';
      refreshRoster(result.lineup.map(x=>x.id),true);
      if(result.lineup.length){const contextual=result.lineup.some(x=>x.source==='electronic'),inferred=result.lineup.some(x=>x.source==='rhythm')||contextual;setStatus((contextual?'Genre-aware YAMNet + audio analysis':inferred?'YAMNet + rhythm inference':'YAMNet estimate')+' · '+result.lineup.length+(contextual?' player':' instrument')+(result.lineup.length===1?'':'s')+(inferred?' estimated':' detected')+(!inferred&&result.lineup.every(x=>x.score<.045)?' · low confidence':''));}
      else{setStatus('No specific instruments recognized. You can correct the lineup below.',true);edit.open=true;}
    }catch(e){
      if(!ensureCurrent(id))return;
      console.warn('Sketch Band model:',e);
      if(preserveScore){mode=current?.kind==='recording'?'recording':'score';if(current?.kind==='recording')analysis=current.analysis;setStatus(current?.kind==='recording'?'Model unavailable · credited instruments and rhythm remain active':'Model unavailable · original score remains active',true);aiButton.hidden=false;}
      else{inference=A.fuseScene({lineup:[],windows:[]},analysis,current?.genre||'');mode=inference.lineup.length?'inference':'manual';setStatus(inference.lineup.length?'Model unavailable · lineup inferred from rhythm and available genre. Retry detection or edit the lineup.':'Beat analysis ready; instrument model unavailable. Retry detection or select a lineup, then play.',true);edit.hidden=false;edit.open=true;refreshRoster(inference.lineup.map(x=>x.id),true);if(current?.kind==='audius')aiButton.hidden=false;}
    }finally{if(ensureCurrent(id)){setProgress(null);setBusy(false);dirty=true;render(true);}}
  }
  async function analyzeDemo(){
    if(!current||!['score','recording'].includes(mode)||loading)return;
    const id=generation,t=current;pausePlayback();setBusy(true);setStatus('Preparing track for AI recognition…');setProgress(.03);
    try{
      const response=await fetch(t.audio);if(!response.ok)throw Error('Starter recording unavailable');const buf=await decode(await response.arrayBuffer());if(!ensureCurrent(id))return;
      const pcm=A.mono16(buf);analysis=A.analyze(pcm);await tryClassifier(pcm,id,true);
    }catch(e){if(ensureCurrent(id)){setBusy(false);setProgress(null);setStatus('Unable to run AI analysis · the current lineup remains active',true);}}
  }
  async function upload(file){
    if(!file)return;if(file.size>90*1024*1024){setStatus('Choose an audio file smaller than 90 MB.',true);return;}
    resetState();const id=generation;showCredit(null);play.disabled=true;aiButton.hidden=true;edit.hidden=true;edit.open=false;current=null;mode='manual';refreshRoster([]);setBusy(true);setProgress(.02);setStatus('Decoding local audio…');
    revealPlayer();$('band-track-title').textContent=file.name.replace(/\.[^.]+$/,'');$('band-track-genre').textContent='Local audio · first 30 seconds';$('band-bpm').textContent='—';$('band-duration').textContent='0:00';updateTrackList();paintWave(Array(96).fill(.05));render(true);
    try{
      const buf=await decode(await file.arrayBuffer());if(!ensureCurrent(id))return;
      if(buf.duration<.5)throw new Error('The clip is too short.');
      const pcm=A.mono16(buf,30),dur=Math.min(30,buf.duration);
      current={id:'local',title:file.name,genre:'Local audio',duration:dur};setDecodedSrc(buf,dur);setStatus('Detecting onsets and tempo…');setProgress(.04);
      await new Promise(r=>setTimeout(r,10));if(!ensureCurrent(id))return;
      analysis=A.polishBeatAnalysis(A.analyze(pcm),current?.genre||'');$('band-bpm').textContent=analysis.bpm?'≈'+String(analysis.bpm):'—';$('band-duration').textContent=fmt(dur);paintWave(analysis.wave);play.disabled=false;edit.hidden=false;edit.open=true;
      await tryClassifier(pcm,id,false);if(ensureCurrent(id))readyPlayback(false);
    }catch(e){if(ensureCurrent(id)){setBusy(false);setProgress(null);play.disabled=true;setStatus('Could not read that audio file. Try an MP3, WAV, or M4A.',true);console.warn(e);}}
  }

  async function readStream(response,maxBytes,signal){
    if(!response.ok)throw new Error('Stream unavailable (HTTP '+response.status+')');
    const type=response.headers.get('content-type')||'';
    if(type.includes('application/json')||type.includes('text/html'))throw Error('The provider did not return audio.');
    if(!response.body||typeof response.body.getReader!=='function'){const b=await response.arrayBuffer();if(b.byteLength>maxBytes)throw Error('Audio is too large.');return b;}
    const reader=response.body.getReader(),chunks=[];let size=0;
    try{while(size<maxBytes){if(signal.aborted)throw Error('Cancelled');const {value,done}=await reader.read();if(done)break;const part=value.subarray(0,maxBytes-size);chunks.push(part);size+=part.length;}}finally{reader.cancel().catch(()=>{});}
    if(!size)throw Error('The stream was empty.');const result=new Uint8Array(size);let p=0;for(const c of chunks){result.set(c,p);p+=c.length;}return result.buffer;
  }
  async function catalogBuffer(t,signal,id){
    // A single contiguous initial byte range normally contains >30 seconds of 320kbps MP3.
    // Limit data held in memory even when a node ignores Range. Never retain audio across sessions.
    const limit=2*1024*1024;
    const r=await fetch(t.stream,{credentials:'omit',signal,headers:{Range:'bytes=0-'+(limit-1)}});
    const bytes=await readStream(r,limit,signal);
    if(!ensureCurrent(id))throw Error('Cancelled');
    try{const buffer=await decode(bytes);if(buffer.duration>=Math.min(29.5,t.duration-.5))return buffer;}catch(e){if(!ensureCurrent(id))throw e;}
    // Some browser decoders require the entire MP3 or a lower-bit-rate format. Retry only on modest tracks.
    if(t.duration>900)throw Error('This stream could not be decoded as a short preview.');
    const fallback=await fetch(t.stream,{credentials:'omit',signal});
    const data=await readStream(fallback,36*1024*1024,signal);return await decode(data);
  }
  async function chooseCatalog(t){
    unlockAudio();resetState();const id=generation,ctrl=new AbortController();remoteAbort=ctrl;let timeout=setTimeout(()=>ctrl.abort(),45000);
    if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;mediaBlob=null;bundledData=null;audio.removeAttribute('src');audio.load();
    current={...t,duration:0};if(mobileBuffered)bufferMode=true;mode='manual';refreshRoster([]);showCredit(t);
    play.disabled=true;aiButton.hidden=true;edit.hidden=true;edit.open=false;setBusy(true);setProgress(.025);
    $('band-track-title').textContent=t.title;$('band-track-title').title=t.title;$('band-track-genre').textContent=t.artist+' · '+t.genre+' · Audius';
    $('band-bpm').textContent='—';$('band-duration').textContent='0:00';$('band-time').textContent='0:00';
    paintWave(Array(96).fill(.05));updateTrackList();setStatus('Preparing a 30-second preview from Audius…');playbackNotice('Preparing audio and instruments…');revealPlayer();render(true);
    A.warmModel().catch(()=>{});
    try{
      const buf=await catalogBuffer(t,ctrl.signal,id);clearTimeout(timeout);if(!ensureCurrent(id))return;
      if(buf.duration<.5)throw Error('Audio excerpt is too short.');
      const dur=Math.min(30,buf.duration),pcm=A.mono16(buf,dur);
      current={...t,duration:dur};remotePCM=pcm;setDecodedSrc(buf,dur);setStatus('Finding beats and tempo…');setProgress(.045);
      await new Promise(r=>setTimeout(r,20));if(!ensureCurrent(id))return;
      analysis=A.polishBeatAnalysis(A.analyze(pcm),current?.genre||'');$('band-bpm').textContent=analysis.bpm?'≈'+String(analysis.bpm):'—';$('band-duration').textContent=fmt(dur);paintWave(analysis.wave);
      await tryClassifier(pcm,id,false);if(!ensureCurrent(id))return;
      play.disabled=false;edit.hidden=false;
      if(inference&&!inference.lineup.length){setStatus('Rhythm ready · no instruments identified. You can select a lineup below.',true);edit.open=true;}
      // The selection tap has already opened the mobile audio session.
      // Start now, with animations driven by the same playback clock.
      readyPlayback();
    }catch(e){
      if(!ensureCurrent(id))return;
      setStatus(ctrl.signal.aborted?'Audio request timed out. Select the track again or try another song.':/HTTP (401|403)/.test(String(e?.message))?'The private preview could not authenticate audio. Open the website in a separate tab and retry.':'Could not prepare this stream. '+String(e?.message||'Try again or select another Audius track.').slice(0,120),true);
      console.warn('Sketch Band Audius audio:',e);setBusy(false);setProgress(null);play.disabled=true;playbackNotice();edit.hidden=true;
    }finally{clearTimeout(timeout);if(remoteAbort===ctrl)remoteAbort=null;}
  }
  function manualChange(){
    const chosen=[...editOptions.querySelectorAll('input:checked')].map(x=>x.value);mode='manual';if(!analysis&&current?.parts){mode='score';}
    refreshRoster(chosen,true);setStatus('Custom lineup · rhythm-synchronized animation');render(true);
  }
  for(const r of A.roles){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=r.id;input.addEventListener('change',manualChange);label.append(input,document.createTextNode(r.label));editOptions.append(label);}
  function statesAt(t){
    if(!current)return roster.map(()=>({pulse:0,energy:0}));
    if(mode==='score')return roster.map(r=>{const part=current.parts?.find(p=>p.role===r.id);return part?A.demoPulse(part,t,current?.bpm):{entered:false,pulse:0,energy:0,level:0};});
    return roster.map(r=>A.performanceState(performance,r,t));
  }
  function render(force=false){
    const t=timeNow(),playing=actuallyPlaying,d=durationNow(),ratio=d?A.clamp(t/d):0,key=Math.floor(t*(compact.matches?30:60));
    if(!force&&!dirty&&key===lastFrame)return;if(!visible&&!force)return;lastFrame=key;dirty=false;
    $('band-time').textContent=fmt(t);if(d)$('band-duration').textContent=fmt(d);seek.value=Math.round(ratio*1000);wave.childNodes.forEach((el,i)=>el.classList.toggle('past',i/Math.max(1,wave.childNodes.length)<ratio));
    const states=statesAt(t);Stage.draw(canvas,roster,states,t,playing&&!reduced.matches);
    const entering=roster.filter((r,i)=>states[i]?.entered!==false),entranceKey=entering.map(r=>r.id).join(',');
    if(entranceKey!==lastEntranceKey){lastEntranceKey=entranceKey;$('band-player-count').textContent=String(entering.length);canvas.setAttribute('aria-label',entering.length?'Sketch band on stage: '+entering.map(r=>r.label).join(', '):'Waiting for instruments to enter');}
    [...$('band-lineup').children].forEach((el,i)=>{const st=states[i];if(!st)return;el.hidden=st.entered===false;el.classList.toggle('active',playing&&st.level>0);el.dataset.level=playing?String(st.level||0):'0';});
    let beat=-1;if(mode==='score'&&current?.bpm)beat=Math.floor(t*current.bpm/60)%4;else if(analysis?.beats?.length){for(let k=analysis.beats.length-1;k>=0;k--)if(analysis.beats[k]<=t){beat=k%4;break;}}
    beatDots.forEach((el,i)=>el.classList.toggle('active',playing&&i===beat));
  }
  play.addEventListener('click',()=>{if(!current||loading)return;if(actuallyPlaying)pausePlayback();else startPlayback(true);});
  audio.addEventListener('playing',()=>{if(!bufferMode){mediaCanPlay=true;syncPlayState();}});
  for(const name of ['pause','ended','waiting','emptied','error'])audio.addEventListener(name,()=>{if(!bufferMode){mediaCanPlay=false;syncPlayState();dirty=true;render(true);}});
  audio.addEventListener('loadedmetadata',()=>{if(!bufferMode){dirty=true;render(true);}});
  audio.addEventListener('seeked',()=>{if(!bufferMode){syncPlayState();dirty=true;render(true);}});
  audio.addEventListener('error',async()=>{if(bufferMode)return;if(bundledData&&!bundledRetry){bundledRetry=true;const data=bundledData,id=generation;try{const r=await fetch(data);if(!r.ok)throw Error('Recording unavailable');const blob=await r.blob();if(!ensureCurrent(id))return;objectUrl=URL.createObjectURL(blob);audio.src=objectUrl;audio.load();playbackNotice('Audio ready — tap Play.');return;}catch{if(!ensureCurrent(id))return;}}if(mediaBlob&&!blobRetry){blobRetry=true;const blob=mediaBlob,id=generation,reader=new FileReader();reader.onload=()=>{if(ensureCurrent(id)){audio.src=reader.result;audio.load();playbackNotice('Audio ready — tap Play.');}};reader.onerror=()=>{if(ensureCurrent(id))setStatus('Audio playback could not start. Retry the recording.',true);};reader.readAsDataURL(blob);return;}if(current&&!loading)setStatus('Audio could not be played. Try another recording.',true);});
  seek.addEventListener('input',()=>{const d=durationNow();if(!d||loading)return;const position=+seek.value/1000*d;
    if(bufferMode&&clip){const resume=requestedPlayback();playRequest++;detachSource();clipOffset=position;resetClock();if(resume&&position<d-.012)startPlayback(false);dirty=true;render(true);}
    else if(audio.readyState>0){try{audio.currentTime=position;dirty=true;render(true);}catch(e){/* Media isn't seekable yet. */}}
  });
  volume.addEventListener('input',()=>{audio.volume=+volume.value;});audio.volume=+volume.value;
  $('band-file').addEventListener('change',e=>{const file=e.target.files?.[0];upload(file);e.target.value='';});aiButton.addEventListener('click',async()=>{if(current?.kind==='audius'&&remotePCM&&!loading){unlockAudio();const id=generation;pausePlayback();play.disabled=true;await tryClassifier(remotePCM,id,false);if(ensureCurrent(id)){play.disabled=false;readyPlayback(!!inference?.lineup?.length);}}else analyzeDemo();});
  if('ResizeObserver' in window){let lastWidth=-1;new ResizeObserver(()=>{const width=canvas.parentElement.clientWidth;if(width!==lastWidth){lastWidth=width;dirty=true;render(true);}}).observe(canvas.parentElement);}
  if(compact.addEventListener)compact.addEventListener('change',()=>{if(waveValues.length)paintWave(waveValues);dirty=true;render(true);});
  if('IntersectionObserver' in window)new IntersectionObserver(entries=>{visible=entries.some(x=>x.isIntersecting);if(visible)render(true);},{rootMargin:'140px'}).observe(player);
  if(reduced.addEventListener)reduced.addEventListener('change',()=>render(true));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){syncPlayState();dirty=true;render(true);}});
  function tick(){syncPlayState();if(visible&&(requestedPlayback()||autoStarting||dirty))render(false);requestAnimationFrame(tick);}
  window.SketchBandApp={
    tracks:demos.map(t=>({id:t.id,title:t.title,artist:t.artist||'Original demo',genre:t.genre,duration:t.duration,kind:t.kind||'demo',labels:(t.roles||t.parts.map(p=>p.role)).map(x=>A.byId[x]?.label||x),description:t.description||''})),
    playById(id){const t=demos.find(x=>x.id===id);if(t)chooseDemo(t,true);},
    playCatalogTrack(t){return chooseCatalog(t);},
    setDiscoverTracks(tracks){discoverTracks=tracks;updateTrackList();},
    showUpload(){pausePlayback();$('band-file').click();},
    pause(){pausePlayback();}
  };
  chooseDemo(demos[0]);requestAnimationFrame(tick);
})();

