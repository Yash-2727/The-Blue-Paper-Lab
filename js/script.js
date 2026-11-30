(function(){
  const $=id=>document.getElementById(id), RECORDS='tbplStripRecords_v1';
  let profiles=ChartManager.load(),selectedProfile=profiles[0],loaded={1:false,2:false,3:false},analyses={},detections={},fileHashes={},inspectionCache={},duplicateFlags={},lastRecord=null,activeEditor=null;
  const today=new Date().toISOString().slice(0,10);
  $('testingDate').value=today;
  if(window.TBPLApi){TBPLApi.health().then(()=>{const el=document.createElement('div');el.className='notice compact';el.textContent='Backend connected · Central database active';el.style.marginBottom='12px';document.querySelector('main')?.prepend(el)}).catch(()=>{const el=document.createElement('div');el.className='notice compact';el.textContent='Backend offline · Local browser storage fallback active';el.style.marginBottom='12px';document.querySelector('main')?.prepend(el)})}$('sampleId').value='TBPL-'+today.replaceAll('-','')+'-'+Math.random().toString(36).slice(2,6).toUpperCase();
  function populateProfiles(){const manufacturers=[...new Set(profiles.map(p=>p.manufacturer))];$('manufacturer').innerHTML=manufacturers.map(m=>`<option>${esc(m)}</option>`).join('');populateModels();renderProfileSummary()}
  function populateModels(){const m=$('manufacturer').value,arr=profiles.filter(p=>p.manufacturer===m);$('stripModel').innerHTML=arr.map(p=>`<option value="${esc(p.id)}">${esc(p.model)}</option>`).join('');selectedProfile=arr[0]||profiles[0];renderProfileSummary()}
  function renderProfileSummary(){if(!selectedProfile)return;$('profileSummary').innerHTML=`<b>${esc(selectedProfile.manufacturer)} · ${esc(selectedProfile.model)}</b><span>${selectedProfile.parameters.length} parameters · ${selectedProfile.parameters.reduce((n,p)=>n+p.levels.length,0)} reference colour levels</span>`}
  function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
  $('manufacturer').addEventListener('change',populateModels);$('stripModel').addEventListener('change',()=>{selectedProfile=profiles.find(p=>p.id===$('stripModel').value)||profiles[0];renderProfileSummary();clearResults()});
  document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('active',x===b));document.querySelectorAll('.view').forEach(v=>v.classList.add('hidden'));$('view-'+b.dataset.view).classList.remove('hidden');if(b.dataset.view==='records')renderRecords();if(b.dataset.view==='charts')renderProfiles();if(b.dataset.view==='map')renderWaterMap()}));

  // v1.7.4: in-app mobile camera capture. The existing upload cards remain
  // unchanged; tapping their existing upload/capture area opens this overlay.
  const cameraCaptureMetadata={};
  let activeCameraRep=null, cameraStream=null, cameraQualityTimer=null, cameraTorchOn=false;
  let cameraModal=null, cameraVideo=null, cameraQualityCanvas=null;
  function ensureCameraModal(){
    if(cameraModal)return;
    cameraModal=document.createElement('div');
    cameraModal.id='tbplCameraModal';
    cameraModal.className='tbpl-camera-modal';
    cameraModal.setAttribute('role','dialog');
    cameraModal.setAttribute('aria-modal','true');
    cameraModal.setAttribute('aria-label','Water test strip camera');
    cameraModal.innerHTML=`
      <div class="tbpl-camera-dialog">
        <div class="tbpl-camera-head"><div><b>Strip camera</b><small>Keep all seven pads inside the frame</small></div><button type="button" class="tbpl-camera-close" aria-label="Close camera">×</button></div>
        <div class="tbpl-camera-stage"><video id="tbplCameraVideo" autoplay playsinline muted></video><div class="tbpl-camera-guide"><span></span><small>Position strip here</small></div></div>
        <div class="tbpl-camera-checks" aria-live="polite">
          <span data-check="brightness">Lighting: checking</span><span data-check="sharpness">Focus: checking</span><span data-check="resolution">Resolution: checking</span>
        </div>
        <p class="tbpl-camera-hint">Use even, diffused light. Avoid glare and shadows. Automatic checks are guidance only.</p>
        <div class="tbpl-camera-actions">
          <button type="button" class="btn secondary tbpl-camera-existing">Choose existing photo</button>
          <button type="button" class="btn secondary tbpl-camera-torch" hidden>Turn on light</button>
          <button type="button" class="btn primary tbpl-camera-capture" disabled>Capture image</button>
        </div>
        <div class="tbpl-camera-error" role="alert"></div>
      </div>`;
    document.body.appendChild(cameraModal);
    cameraVideo=cameraModal.querySelector('video');
    cameraQualityCanvas=document.createElement('canvas');
    cameraModal.querySelector('.tbpl-camera-close').addEventListener('click',closeCamera);
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&cameraModal?.classList.contains('open'))closeCamera()});
    cameraModal.addEventListener('click',e=>{if(e.target===cameraModal)closeCamera()});
    cameraModal.querySelector('.tbpl-camera-capture').addEventListener('click',captureCameraImage);
    cameraModal.querySelector('.tbpl-camera-existing').addEventListener('click',()=>{
      const input=document.querySelector(`.strip-file[data-rep="${activeCameraRep}"]`);
      delete cameraCaptureMetadata[activeCameraRep];
      closeCamera();
      if(input)input.click();
    });
    cameraModal.querySelector('.tbpl-camera-torch').addEventListener('click',toggleCameraTorch);
  }
  function cameraStatus(key,text,state='neutral'){
    const el=cameraModal?.querySelector(`[data-check="${key}"]`);
    if(!el)return;
    el.textContent=text;
    el.className='tbpl-camera-check '+state;
  }
  async function openCamera(rep){
    activeCameraRep=rep;
    ensureCameraModal();
    cameraModal.classList.add('open');
    document.body.classList.add('tbpl-camera-open');
    cameraModal.querySelector('.tbpl-camera-error').textContent='';
    cameraModal.querySelector('.tbpl-camera-capture').disabled=true;
    cameraModal.querySelector('.tbpl-camera-torch').hidden=true;
    if(!navigator.mediaDevices?.getUserMedia){
      cameraModal.querySelector('.tbpl-camera-error').textContent='Live camera access is unavailable in this browser or context. Choose an existing photo instead. Camera access normally requires HTTPS or localhost.';
      cameraModal.querySelector('.tbpl-camera-existing').focus();
      return;
    }
    try{
      cameraStream=await navigator.mediaDevices.getUserMedia({
        audio:false,
        video:{
          facingMode:{ideal:'environment'},
          width:{ideal:1920},
          height:{ideal:1080}
        }
      });
      cameraVideo.srcObject=cameraStream;
      await cameraVideo.play();
      const track=cameraStream.getVideoTracks()[0];
      const caps=track.getCapabilities?track.getCapabilities():{};
      const settings=track.getSettings?track.getSettings():{};
      // Request continuous auto modes only when the camera explicitly exposes them.
      const advanced={};
      if(caps.focusMode?.includes('continuous'))advanced.focusMode='continuous';
      if(caps.exposureMode?.includes('continuous'))advanced.exposureMode='continuous';
      if(caps.whiteBalanceMode?.includes('continuous'))advanced.whiteBalanceMode='continuous';
      if(Object.keys(advanced).length){try{await track.applyConstraints({advanced:[advanced]})}catch(_){}}
      if(caps.torch)cameraModal.querySelector('.tbpl-camera-torch').hidden=false;
      cameraCaptureMetadata[rep]={
        source:'mobile-camera',capturedAt:new Date().toISOString(),
        facingMode:settings.facingMode||'environment',
        width:settings.width||cameraVideo.videoWidth,height:settings.height||cameraVideo.videoHeight,
        frameRate:settings.frameRate||null,
        focusMode:settings.focusMode||null,exposureMode:settings.exposureMode||null,
        whiteBalanceMode:settings.whiteBalanceMode||null,torchAvailable:!!caps.torch
      };
      cameraQualityTimer=setInterval(updateLiveCameraQuality,650);
      updateLiveCameraQuality();
    }catch(err){
      const messages={
        NotAllowedError:'Camera permission was denied. Allow camera access in your browser settings, or choose an existing photo.',
        NotFoundError:'No compatible camera was found. Choose an existing photo instead.',
        NotReadableError:'The camera is being used by another application. Close other camera apps and try again.',
        OverconstrainedError:'The requested camera settings are unavailable on this device. Try another camera or choose an existing photo.'
      };
      cameraModal.querySelector('.tbpl-camera-error').textContent=messages[err.name]||`Could not start the camera: ${err.message||err.name}. You can choose an existing photo instead.`;
    }
  }
  function updateLiveCameraQuality(){
    if(!cameraVideo||!cameraVideo.videoWidth||!cameraVideo.videoHeight)return;
    const w=160,h=Math.max(90,Math.round(160*cameraVideo.videoHeight/cameraVideo.videoWidth));
    cameraQualityCanvas.width=w;cameraQualityCanvas.height=h;
    const ctx=cameraQualityCanvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(cameraVideo,0,0,w,h);
    const data=ctx.getImageData(0,0,w,h).data;
    let sum=0,clipped=0,lapSum=0,lapSq=0,count=0;
    const gray=new Float32Array(w*h);
    for(let i=0,p=0;i<data.length;i+=4,p++){
      const y=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
      gray[p]=y;sum+=y;if(y>250)clipped++;
    }
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=y*w+x;
      const lap=gray[i-1]+gray[i+1]+gray[i-w]+gray[i+w]-4*gray[i];
      lapSum+=lap;lapSq+=lap*lap;count++;
    }
    const mean=sum/(w*h),clippedRatio=clipped/(w*h);
    const lapVar=count?lapSq/count-(lapSum/count)**2:0;
    const brightState=(mean<45||mean>225||clippedRatio>.12)?'warn':'good';
    cameraStatus('brightness',`Lighting: ${mean<45?'too dark':mean>225||clippedRatio>.12?'too bright':'acceptable'} (${Math.round(mean)}/255)`,brightState);
    // Laplacian variance is a coarse live focus indicator, not a calibrated blur test.
    cameraStatus('sharpness',`Focus: ${lapVar<35?'hold steady / refocus':'detail detected'}`,lapVar<35?'warn':'good');
    const resolutionOK=cameraVideo.videoWidth>=800&&cameraVideo.videoHeight>=600;
    cameraStatus('resolution',`Resolution: ${cameraVideo.videoWidth}×${cameraVideo.videoHeight}`,resolutionOK?'good':'warn');
    cameraModal.querySelector('.tbpl-camera-capture').disabled=false;
  }
  async function toggleCameraTorch(){
    const track=cameraStream?.getVideoTracks()[0];if(!track)return;
    try{
      cameraTorchOn=!cameraTorchOn;
      await track.applyConstraints({advanced:[{torch:cameraTorchOn}]});
      cameraModal.querySelector('.tbpl-camera-torch').textContent=cameraTorchOn?'Turn off light':'Turn on light';
    }catch(err){
      cameraTorchOn=false;
      cameraModal.querySelector('.tbpl-camera-error').textContent='This device does not allow torch control from the browser. Use steady external lighting.';
    }
  }
  function closeCamera(){
    if(cameraQualityTimer){clearInterval(cameraQualityTimer);cameraQualityTimer=null}
    if(cameraStream){cameraStream.getTracks().forEach(t=>t.stop());cameraStream=null}
    if(cameraVideo)cameraVideo.srcObject=null;
    if(cameraModal)cameraModal.classList.remove('open');
    document.body.classList.remove('tbpl-camera-open');
    cameraTorchOn=false;
  }
  function captureCameraImage(){
    if(!cameraVideo?.videoWidth||!activeCameraRep)return;
    const canvas=document.createElement('canvas');
    canvas.width=cameraVideo.videoWidth;canvas.height=cameraVideo.videoHeight;
    canvas.getContext('2d').drawImage(cameraVideo,0,0,canvas.width,canvas.height);
    const rep=activeCameraRep;
    const track=cameraStream?.getVideoTracks()[0];
    const settings=track?.getSettings?track.getSettings():{};
    cameraCaptureMetadata[rep]={...(cameraCaptureMetadata[rep]||{}),capturedAt:new Date().toISOString(),
      width:canvas.width,height:canvas.height,iso:settings.iso||null,
      exposureTime:settings.exposureTime||null,focusDistance:settings.focusDistance||null,
      torch:cameraTorchOn,qualitySnapshot:cameraModal.querySelector('.tbpl-camera-checks').innerText};
    canvas.toBlob(blob=>{
      if(!blob){cameraModal.querySelector('.tbpl-camera-error').textContent='The image could not be created. Please try again.';return}
      const file=new File([blob],`TBPL-camera-strip-${rep}-${Date.now()}.jpg`,{type:'image/jpeg',lastModified:Date.now()});
      const input=document.querySelector(`.strip-file[data-rep="${rep}"]`);
      if(!input){closeCamera();return}
      try{
        const transfer=new DataTransfer();transfer.items.add(file);input.files=transfer.files;
        closeCamera();
        input.dispatchEvent(new Event('change',{bubbles:true}));
      }catch(err){
        closeCamera();
        alert('This browser could not pass the captured image to the existing analysis workflow. Please use Choose existing photo.');
      }
    },'image/jpeg',.96);
  }
  document.querySelectorAll('.upload-zone').forEach(zone=>{
    zone.addEventListener('click',e=>{
      // Keep the existing card design and use its current upload/capture affordance.
      e.preventDefault();
      const rep=+zone.querySelector('.strip-file')?.dataset.rep;
      if(rep)openCamera(rep);
    });
  });

  document.querySelectorAll('.strip-file').forEach(input=>input.addEventListener('change',async e=>{
    const rep=+e.target.dataset.rep,file=e.target.files[0];if(!file)return;
    loaded[rep]=false;delete analyses[rep];delete detections[rep];delete fileHashes[rep];delete inspectionCache[rep];delete duplicateFlags[rep];
    const oldPicker=document.querySelector(`[data-rep="${rep}"] .pad-picker`);if(oldPicker)oldPicker.remove();
    try{
      const canvas=$('canvas'+rep);await ImageEngine.loadImage(file,canvas);
      const inspection=ImageVerifier.inspect(canvas),verdict=inspection.verification,det=inspection.detection;
      const orientation=det.accepted?assessStripOrientation(canvas,det):{accepted:false,status:'blocked',label:'Strip verification failed',reason:'The image does not pass the strip identity gate. Manual pad marking is disabled. Upload a clear image of the actual seven-pad strip.'};
      detections[rep]=det;inspectionCache[rep]={...inspection,orientation};fileHashes[rep]=await ImageEngine.hashFile(file);
      // Recompute all slots whenever one upload changes, so stale duplicate
      // warnings disappear when an image is replaced or cleared.
      refreshDuplicateFlags();
      loaded[rep]=!!(verdict.accepted&&det.accepted&&orientation.accepted);
      const card=document.querySelector(`[data-rep="${rep}"]`);
      card.querySelector('.preview-wrap').style.display='flex';card.querySelector('.rep-status').textContent=loaded[rep]?(orientation.status==='review'?'✓ 7 pads · review orientation':'✓ Orientation verified'):orientation.status==='reversed'?'✕ Upside down':orientation.status==='uncertain'?'✕ Check orientation':det.accepted?'✕ Check image':'Image rejected';
      card.querySelector('.upload-zone').style.display='none';card.querySelector('.preview-wrap').querySelector('canvas').style.maxHeight='155px';
      renderVerification(rep,verdict,det,duplicateFlags[rep]||null,orientation);
      card.querySelector('.analyze-one').disabled=!loaded[rep];
      clearResults();
      $('analysisStatus').textContent=loaded[rep]?(orientation.status==='review'?`Strip ${rep}: seven pads detected. Confirm Nitrate is at the top and pH at the bottom; chart-based orientation is advisory.`:`Strip ${rep}: seven pads detected and orientation likely correct.`):orientation.status==='reversed'?`Strip ${rep}: likely upside down. Rotate 180° and upload again.`:orientation.status==='uncertain'?`Strip ${rep}: orientation uncertain. Retake with Nitrate at the top and pH at the bottom.`:`Strip ${rep}: image rejected by strip verification. Upload a clear photo of the actual strip; manual marking is disabled.`;
    }catch(err){loaded[rep]=false;alert('Could not load image: '+err.message)}
  }));

  // Orientation gate: compare the detected pad sequence in its current order
  // against the manufacturer-specific parameter chart, then compare the
  // reversed sequence. This is a conservative screening heuristic, not AI.
  function assessStripOrientation(canvas,det){
    if(!det||!det.accepted||!Array.isArray(det.points)||det.points.length!==7||
       !selectedProfile||!Array.isArray(selectedProfile.parameters)||selectedProfile.parameters.length!==7){
      return {accepted:false,status:'unavailable',label:'Orientation could not be verified',reason:'Seven detected pads and a seven-parameter chart profile are required.',directScore:null,reversedScore:null,margin:null};
    }
    const colours=det.points.map(point=>ImageEngine.samplePad(canvas,point));
    const scoreOrder=order=>{
      const scores=selectedProfile.parameters.map((param,i)=>{
        const ranked=ColourMatcher.matchAll(colours[order[i]],param);
        return ranked.length?ranked[0].deltaE2000:Infinity;
      }).filter(Number.isFinite).sort((a,b)=>a-b);
      if(scores.length!==7)return Infinity;
      // Median reduces the influence of one unusual/poorly developed pad.
      return scores.length%2?scores[3]:(scores[2]+scores[3])/2;
    };
    const directScore=scoreOrder([0,1,2,3,4,5,6]);
    const reversedScore=scoreOrder([6,5,4,3,2,1,0]);
    const margin=+(reversedScore-directScore).toFixed(3);
    // Require both a meaningful absolute separation and a relative advantage.
    // These are conservative prototype thresholds and need validation.
    // The reference HEX chart is a photographic approximation, so orientation
    // must not block valid strips on small score differences. Reject only a
    // strong reverse-order advantage; otherwise accept with a visual-review flag.
    const directClearlyBetter=margin>=3.0&&directScore<=reversedScore*.80;
    const reverseClearlyBetter=margin<=-3.0&&reversedScore<=directScore*.80;
    if(directClearlyBetter){
      return {accepted:true,status:'forward',label:'Orientation likely correct',reason:'Detected pad order is clearly closer to the manufacturer profile in the expected order.',directScore:+directScore.toFixed(3),reversedScore:+reversedScore.toFixed(3),margin};
    }
    if(reverseClearlyBetter){
      return {accepted:false,status:'reversed',label:'Likely upside-down strip',reason:'The reversed pad sequence is substantially closer to the approximate chart profile. Rotate 180° and upload again.',directScore:+directScore.toFixed(3),reversedScore:+reversedScore.toFixed(3),margin};
    }
    return {accepted:true,status:'review',label:'Orientation requires visual confirmation',reason:'Chart comparison is not decisive because the reference colours are approximate. Confirm Nitrate is at the top and pH at the bottom before analysis.',directScore:+directScore.toFixed(3),reversedScore:+reversedScore.toFixed(3),margin};
  }

  function refreshDuplicateFlags(){
    [1,2,3].forEach(n=>{duplicateFlags[n]=null;});
    for(let i=1;i<=3;i++)for(let j=i+1;j<=3;j++){
      if(fileHashes[i]&&fileHashes[i]===fileHashes[j]){duplicateFlags[i]=j;duplicateFlags[j]=i;}
    }
    [1,2,3].forEach(n=>{
      const cached=inspectionCache[n];
      if(cached&&detections[n])renderVerification(n,cached.verification,detections[n],duplicateFlags[n]||null,cached.orientation);
    });
  }

  function renderVerification(rep,v,d,duplicateOf=null,orientation=null){
    const box=$('verify'+rep),pass=!!(v.accepted&&d&&d.accepted&&orientation&&orientation.accepted);
    box.className='verification-result '+(orientation&&orientation.status==='review'&&pass?'review':pass?'pass':'fail');
    const lines=[pass?`STRIP VERIFIED · 7 PADS LOCATED · ${d.confidence}% detection confidence`:'IMAGE / PAD VERIFICATION NEEDS REVIEW',...(duplicateOf?[`Exact same source file as Strip ${duplicateOf}. This is an exact-file duplicate, not a background/pattern similarity warning.`]:[]),...(orientation?[`ORIENTATION: ${orientation.label} · forward score ${orientation.directScore??'—'} · reversed score ${orientation.reversedScore??'—'}`,...(orientation.status==='review'||!orientation.accepted?[orientation.reason]:[])]:['ORIENTATION: not assessed']),`Strip pattern: ${v.identity||'not detected'} · ${v.axis||d?.axis||'axis unavailable'}`,`Automatic pad detection: ${d?.points?.length||0}/7 · alignment ${d?.alignmentRatio??'—'} · spacing variation ${d?.gapCV??'—'}`,`Focus: ${v.focus??d?.focus??'—'} · Brightness: ${v.brightness??d?.brightness??'—'}`,...(v.blockers||[]),...(d&&!d.accepted?[d.reason||'Seven pads could not be detected confidently.']:[]),...(v.warnings||[])];
    box.innerHTML=lines.map((t,i)=>`<div>${i===0?'<b>':''}${esc(t)}${i===0?'</b>':''}</div>`).join('');

  }

  document.querySelectorAll('.clear-one').forEach(b=>b.addEventListener('click',()=>clearRep(+b.dataset.rep)));
  function clearRep(n){delete cameraCaptureMetadata[n];loaded[n]=false;delete analyses[n];delete detections[n];delete fileHashes[n];delete inspectionCache[n];delete duplicateFlags[n];const card=document.querySelector(`[data-rep="${n}"]`);const oldPicker=card.querySelector('.pad-picker');if(oldPicker)oldPicker.remove();card.querySelector('.preview-wrap').style.display='none';card.querySelector('.upload-zone').style.display='flex';card.querySelector('.rep-status').textContent='Waiting for image';card.querySelector('.strip-file').value='';card.querySelector('.analyze-one').disabled=false;$('verify'+n).className='verification-result';$('verify'+n).textContent='Image verification will run after upload.';const c=$('canvas'+n);c.width=0;c.height=0;refreshDuplicateFlags();clearResults()}
  document.querySelectorAll('.analyze-one').forEach(b=>b.addEventListener('click',()=>analyzeRep(+b.dataset.rep)));
  function analyzeRep(n){
    if(!loaded[n]){alert('Strip '+n+' did not pass verification and seven-pad detection. Upload a clear photo showing all seven pads.');return}
    const canvas=$('canvas'+n);ImageEngine.restore(canvas);const inspection=ImageVerifier.inspect(canvas),v=inspection.verification,det=inspection.detection,orientation=assessStripOrientation(canvas,det);
    if(!v.quality?.accepted||!det.accepted||det.points.length!==7||!orientation.accepted){loaded[n]=false;detections[n]=det;inspectionCache[n]={...inspection,orientation};renderVerification(n,v,det,duplicateFlags[n]||null,orientation);document.querySelector(`[data-rep="${n}"] .analyze-one`).disabled=true;alert('Automatic detection could not confidently locate all seven pads. Colour analysis is blocked. Retake the image.');return}
    const q=ImageEngine.quality(canvas);analyses[n]={quality:q,verification:v,detection:det,pads:[]};
    const box=renderPadPicker(n,det);
    // Refresh the concentration table once all three replicate strips have
    // seven automatically sampled pads. This completion check was defined
    // but not called in the previous build, leaving chart matches on the
    // replicate cards without producing the final comparison table.
    renderResultsIfComplete();
    const completed=[1,2,3].filter(rep=>analyses[rep] &&
      analyses[rep].pads.length===selectedProfile.parameters.length &&
      analyses[rep].pads.every(pad=>pad && pad.match && pad.match.value!==undefined)).length;
    $('analysisStatus').textContent=`Strip ${n}: seven pads sampled after orientation verification, using central-region median colour extraction and compared with the Aquarium 7-in-1 chart. ${completed}/3 strips analyzed.`;
    return box;
  }
  function renderPadPicker(n,det){
    const card=document.querySelector(`[data-rep="${n}"]`),canvas=$('canvas'+n);let old=card.querySelector('.pad-picker');if(old)old.remove();
    const box=document.createElement('div');box.className='pad-picker';
    box.innerHTML='<p class="muted"><b>Automatic pad detection and orientation check complete.</b> Numbered markers show the detected pad centres. The parameter order was checked against the selected manufacturer chart before sampling.</p><div class="pad-list"></div><p class="muted detection-note"></p>';
    const list=box.querySelector('.pad-list'),ctx=canvas.getContext('2d');
    // Sample all seven pads from the unmarked source pixels before drawing overlay markers.
    selectedProfile.parameters.forEach((p,i)=>{
      const point=det.points[i];
      const radius=Math.max(2,Math.min(6,Math.floor(Math.min(point.width,point.height)*.16)));
      const colour=ImageEngine.samplePad(canvas,point);
      const match=ColourMatcher.match(colour,p);
      analyses[n].pads[i]={parameter:p.name,colour,match,x:point.x,y:point.y,autoDetected:true,detectionConfidence:det.confidence};
      const row=document.createElement('div');row.className='pad-row';
      row.innerHTML=`<span><b>${i+1}. ${esc(p.name)}</b></span><span><i class="swatch" style="background:${colour.hex}"></i>${colour.hex}<small class="muted">${colour.sampleCount||0} pixels · ${colour.regionCount||1} regions · median-of-medians</small></span><span>Closest chart level: <b>${esc(match.value)} ${esc(p.unit)}</b><small class="muted">Best ΔE₀₀ ${match.deltaE2000.toFixed(2)} · next ${match.secondBest?match.secondBest.deltaE2000.toFixed(2):'—'} · gap ${match.matchGap??'—'}</small><small class="muted">Top matches: ${(match.topMatches||[]).map(m=>`${esc(m.value)} (${m.deltaE2000.toFixed(2)})`).join(' · ')}</small></span>`;
      list.appendChild(row);
    });
    const orientation=inspectionCache[n]?.orientation;box.querySelector('.detection-note').textContent=`Detection confidence: ${det.confidence}% · Direction: ${det.axis==='vertical'?'top to bottom':'left to right'} · Orientation: ${orientation?.label||'not verified'} · Seven pad regions detected. Review the overlay before accepting the readings.`;
    card.appendChild(box);
    // Overlay is drawn only after all colour samples have been extracted.
    ctx.save();ctx.lineWidth=Math.max(2,canvas.width/350);ctx.font=`bold ${Math.max(12,canvas.width/38)}px Arial`;ctx.textAlign='center';ctx.textBaseline='middle';
    const padLeft=Math.min(...det.points.map(p=>p.x-p.width*.55)),padTop=Math.min(...det.points.map(p=>p.y-p.height*.55));
    const padRight=Math.max(...det.points.map(p=>p.x+p.width*.55)),padBottom=Math.max(...det.points.map(p=>p.y+p.height*.55));
    ctx.strokeStyle='#0b8f83';ctx.lineWidth=Math.max(2,canvas.width/420);ctx.setLineDash([Math.max(5,canvas.width/100),Math.max(3,canvas.width/180)]);ctx.strokeRect(padLeft,padTop,padRight-padLeft,padBottom-padTop);ctx.setLineDash([]);
    det.points.forEach((pt,i)=>{const r=Math.max(10,Math.min(pt.width,pt.height)*.42);ctx.beginPath();ctx.arc(pt.x,pt.y,r,0,Math.PI*2);ctx.strokeStyle='#00a6a6';ctx.stroke();ctx.fillStyle='#063b46';ctx.fill();ctx.fillStyle='#fff';ctx.fillText(String(i+1),pt.x,pt.y)});ctx.restore();
    return box;
  }
  function renderResultsIfComplete(){if([1,2,3].some(n=>!analyses[n]||analyses[n].pads.length!==selectedProfile.parameters.length||analyses[n].pads.some(x=>!x)))return;renderResults()}
  function median(vals){const a=vals.map(Number).sort((x,y)=>x-y);return a.length%2?a[(a.length-1)/2]:(a[a.length/2-1]+a[a.length/2])/2}
  function renderResults(){
    const results=selectedProfile.parameters.map((p,i)=>{
      const vals=[1,2,3].map(n=>analyses[n].pads[i].match.value),nums=vals.map(Number),med=median(nums),variation=Math.max(...nums)-Math.min(...nums);
      const diagnostics=[1,2,3].map(n=>analyses[n].pads[i].match);
      return {parameter:p.name,unit:p.unit,values:vals,median:String(med),variation:String(variation),diagnostics};
    });
    lastRecord=collectRecord(results);
    $('resultsArea').innerHTML=`<div class="muted" style="margin-bottom:10px">Matching combines CIEDE2000 colour difference with a normalized-colour consistency check. Pad colours are robustly sampled from central regions to reduce glare, shadows and outliers. The chart swatches remain photo-derived approximations; colour matching is not a validated concentration-accuracy score.</div>
    <table class="results-table"><thead><tr><th>Parameter</th><th>Unit</th><th>Strip 1</th><th>Strip 2</th><th>Strip 3</th><th>Median / selected</th><th>Range</th></tr></thead><tbody>${results.map((r,i)=>`<tr><td><b>${esc(r.parameter)}</b></td><td>${esc(r.unit)}</td>${r.values.map((v,j)=>`<td><i class="swatch" style="background:${analyses[j+1].pads[i].colour.hex}"></i>${esc(v)}<small class="muted">ΔE₀₀ ${analyses[j+1].pads[i].match.deltaE2000.toFixed(2)}</small></td>`).join('')}<td><input class="median-edit" data-index="${i}" value="${esc(r.median)}"></td><td>${esc(r.variation)}</td></tr>`).join('')}</tbody></table>
    <details class="match-diagnostics"><summary>View colour-match diagnostics (top 3 chart matches per strip)</summary>
      ${results.map((r,i)=>`<div class="diagnostic-param"><b>${esc(r.parameter)}</b><div class="diagnostic-grid">${[1,2,3].map(n=>{const pad=analyses[n].pads[i],m=pad.match;return `<div class="diagnostic-card"><b>Strip ${n}</b><div><i class="swatch" style="background:${pad.colour.hex}"></i>Measured ${pad.colour.hex}</div><small>Pixels sampled: ${pad.colour.sampleCount||'—'} · ${pad.colour.regionCount||1} regions · channel spread R/G/B: ${pad.colour.channelSpread?`${pad.colour.channelSpread.r}/${pad.colour.channelSpread.g}/${pad.colour.channelSpread.b}`:'—'}</small><div><b>${m.assessment?.label||'Match status unavailable'}</b>${m.assessment?.review?' · Manual review recommended':''}</div><ol>${(m.topMatches||[]).map(x=>`<li>${esc(x.value)} ${esc(r.unit)} — ΔE₀₀ ${x.deltaE2000.toFixed(2)} <span class="swatch tiny" style="background:${x.hex}"></span></li>`).join('')}</ol><small>Best-to-second gap: ${m.matchGap??'—'}</small><small>${esc(m.assessment?.reason||'')}</small></div>`}).join('')}</div></div>`).join('')}
    </details>
    <div class="notice compact"><b>Automatic image verification:</b> ${[1,2,3].map(n=>`Strip ${n}: pattern detected (${analyses[n].verification.detectedPadRegions} pad regions; focus ${analyses[n].verification.focus})`).join(' · ')}. Technician inspection is still required.</div>
    <div class="notice compact"><b>Image quality:</b> ${[1,2,3].map(n=>`Strip ${n}: ${esc(analyses[n].quality.label)} (${analyses[n].quality.warnings.join(', ')||'no basic warning'})`).join(' · ')}</div>
    <div class="notice compact"><b>Match review:</b> ${results.some(r=>r.diagnostics.some(m=>m.assessment?.review))?'At least one parameter has a close competing chart match. Review its top-three scores and confirm manually.':'No close top-two match was flagged by the provisional ranking check.'} The ambiguity flag is a screening heuristic, not a validated accuracy threshold. No analytical accuracy is claimed.</div><div class="notice compact"><b>Reference-chart calibration:</b> Current HEX swatches are visual estimates from bottle photographs. For better traceability, use a flat, evenly lit chart image or manually enter calibrated swatch HEX values in Chart Profiles. Do not treat the current chart as instrument-calibrated.</div>`;
    $('saveRecord').disabled=false;$('downloadReport').disabled=false;
    document.querySelectorAll('.median-edit').forEach(inp=>inp.addEventListener('change',()=>{lastRecord.results[+inp.dataset.index].median=inp.value}));
  }
  function collectRecord(results){let gps=null;try{gps=JSON.parse($('gpsStatus').dataset.coords||'null')}catch(_){}return {gps:gps?{latitude:gps.lat,longitude:gps.lon,accuracy:gps.accuracy||null,capturedAt:gps.capturedAt||new Date().toISOString(),source:'device-gps'}:null,locationSource:gps?'gps':($('pincode').value?'pincode-only':'manual'),sampleId:$('sampleId').value,testingDate:$('testingDate').value,customer:$('customer').value,customerMobile:$('customerMobile').value,customerEmail:$('customerEmail').value,customerOrganization:$('customerOrganization').value,customerAddress:$('customerAddress').value,technician:$('technician').value,waterSource:$('waterSource').value,pincode:$('pincode').value,location:$('location').value,manufacturer:selectedProfile.manufacturer,model:selectedProfile.model,profileId:selectedProfile.id,chartSnapshot:selectedProfile,notes:$('notes').value,results,replicates:[1,2,3].map(n=>({rep:n,fileName:ImageEngine.images['canvas'+n]?.fileName,sourceFileHash:fileHashes[n],captureMetadata:cameraCaptureMetadata[n]||{source:'file-upload'},duplicateOf:duplicateFlags[n]||null,quality:analyses[n].quality,verification:analyses[n].verification,orientation:inspectionCache[n]?.orientation||null,pads:analyses[n].pads})),savedAt:new Date().toISOString()}}
  function clearResults(){$('resultsArea').className='empty-state';$('resultsArea').textContent='Results will appear after all three strips are analyzed.';$('saveRecord').disabled=true;$('downloadReport').disabled=true;lastRecord=null}
  $('analyzeAll').addEventListener('click',()=>{
    if(![1,2,3].every(n=>loaded[n])){
      alert('All three images must pass strip/pad verification and orientation review. Images failing automatic strip verification are rejected; manual pad marking is not available.');
      return;
    }
    const exactDuplicatePair=[];
    for(let i=1;i<=3;i++)for(let j=i+1;j<=3;j++)if(fileHashes[i]&&fileHashes[i]===fileHashes[j])exactDuplicatePair.push(`Strip ${i} and Strip ${j}`);
    if(exactDuplicatePair.length){
      alert('The following uploads are byte-identical copies of the same source file: '+exactDuplicatePair.join('; ')+'. Please upload a separate photograph for each replicate. Similar backgrounds or similar-looking strip patterns are not treated as duplicates.');
      return;
    }
    [1,2,3].forEach(analyzeRep);
    renderResultsIfComplete();
    if([1,2,3].every(n=>analyses[n] && analyses[n].pads.length===selectedProfile.parameters.length)){
      $('analysisStatus').textContent='All three strips analyzed. Seven parameter concentrations have been matched against the selected Aquarium 7-in-1 chart using CIEDE2000. Review the median and variation table below.';
    }
  });
  $('resetTest').addEventListener('click',()=>{[1,2,3].forEach(clearRep);$('sampleId').value='TBPL-'+today.replaceAll('-','')+'-'+Math.random().toString(36).slice(2,6).toUpperCase();$('analysisStatus').textContent='Test reset.'});
  $('saveRecord').addEventListener('click',async()=>{if(!lastRecord)return;const btn=$('saveRecord');btn.disabled=true;try{if(!lastRecord.gps&&navigator.geolocation){try{const pos=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:9000,maximumAge:30000}));lastRecord.gps={latitude:pos.coords.latitude,longitude:pos.coords.longitude,accuracy:pos.coords.accuracy,capturedAt:new Date().toISOString(),source:'device-gps'};lastRecord.locationSource='gps';$('gpsStatus').textContent=`GPS captured on save: ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;$('gpsStatus').dataset.coords=JSON.stringify({lat:pos.coords.latitude,lon:pos.coords.longitude,accuracy:pos.coords.accuracy,capturedAt:lastRecord.gps.capturedAt})}catch(_){lastRecord.locationSource=$('pincode').value?'pincode-only':'manual'}}if(window.TBPLApi){await TBPLApi.saveSample(lastRecord);$('analysisStatus').textContent='Record saved to the central database.';alert('Test record saved to the database.')}else throw new Error('Backend client unavailable')}catch(err){if(/already exists/i.test(err.message)){alert(err.message);btn.disabled=false;return}const arr=JSON.parse(localStorage.getItem(RECORDS)||'[]');if(arr.some(r=>r.sampleId===lastRecord.sampleId)){alert('This Sample ID already exists in local records.');btn.disabled=false;return}arr.unshift(lastRecord);localStorage.setItem(RECORDS,JSON.stringify(arr));$('analysisStatus').textContent='Backend unavailable; record saved in this browser only. '+err.message;alert('Backend unavailable. Record saved locally on this browser only.')}finally{btn.disabled=false}});
  $('downloadReport').addEventListener('click',()=>{if(lastRecord)ReportGenerator.download(lastRecord)});
  $('openMapFromTest')?.addEventListener('click',()=>{document.querySelector('.nav[data-view=\"map\"]')?.click()});
  $('closeMap')?.addEventListener('click',()=>{document.querySelector('.nav[data-view=\"testing\"]')?.click()});
  $('refreshMap')?.addEventListener('click',renderWaterMap);
  $('getLocation').addEventListener('click',()=>{if(!navigator.geolocation){$('gpsStatus').textContent='GPS not supported';return}navigator.geolocation.getCurrentPosition(pos=>{$('gpsStatus').textContent=`GPS: ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;$('gpsStatus').dataset.coords=JSON.stringify({lat:pos.coords.latitude,lon:pos.coords.longitude,accuracy:pos.coords.accuracy,capturedAt:new Date().toISOString()})},()=>{$('gpsStatus').textContent='Location permission denied or unavailable'})});
  async function renderRecords(){let arr=[];try{const response=await TBPLApi.listSamples({limit:500});arr=response.data||[];$('recordsList').dataset.source='database'}catch(err){arr=JSON.parse(localStorage.getItem(RECORDS)||'[]');$('recordsList').dataset.source='local';$('recordsList').dataset.error=err.message}$('recordsList').innerHTML=($('recordsList').dataset.source==='local'?`<p class="notice compact">Backend unavailable; showing browser-local records only. ${esc($('recordsList').dataset.error||'')}</p>`:'')+(arr.length?arr.map((r,i)=>`<div class="record-row"><div><b>${esc(r.sampleId)} · ${esc(r.customer||'No customer')}</b><small>${esc(r.testingDate)} · ${esc(r.waterSource)} · ${esc(r.manufacturer)} / ${esc(r.model)}</small></div><div><button class="btn small secondary" data-record="${i}">Download report</button></div></div>`).join(''):'<div class="empty-state">No saved records yet.</div>');document.querySelectorAll('[data-record]').forEach(b=>b.addEventListener('click',()=>ReportGenerator.download(arr[+b.dataset.record])))}
  $('exportRecords').addEventListener('click',async()=>{try{const rows=await TBPLApi.exportSamples();downloadJson(rows,'tbpl-test-records.json')}catch(err){downloadJson(JSON.parse(localStorage.getItem(RECORDS)||'[]'),'tbpl-test-records-local.json');alert("Backend export unavailable; exported this browser local records instead.")}});
  function downloadJson(data,name){const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url)}

  // Full-screen geographic dashboard. GPS points are exact; pincode geocoding is approximate.
  let tbplLeafletMap=null, tbplMapLayer=null, tbplMapRecords=[];
  const mapEsc=esc;
  function mapStatus(record){
    const diagnostics=(record.results||[]).flatMap(x=>x.diagnostics||[]);
    if(!record.results?.length)return 'unknown';
    if(diagnostics.some(d=>d.assessment?.review))return 'review';
    return 'within'; // means no review flag from the provisional colour matcher, not regulatory compliance.
  }
  function recordCoords(r){
    const g=r.gps||r.locationGps||r.coordinates;
    const lat=Number(g?.latitude??g?.lat),lon=Number(g?.longitude??g?.lon);
    return Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180?[lat,lon]:null;
  }
  async function getMapRecords(){
    try{const response=await TBPLApi.listSamples({limit:1000});return response.data||[]}
    catch(_){return JSON.parse(localStorage.getItem(RECORDS)||'[]')}
  }
  function mapPopup(r,approx=false){
    const status=mapStatus(r), badge=status==='review'?'Review recommended':status==='within'?'No review flag':'Insufficient data';
    const results=(r.results||[]).map(x=>`<tr><td>${mapEsc(x.parameter)}</td><td>${mapEsc(x.median??'—')} ${mapEsc(x.unit||'')}</td></tr>`).join('');
    return `<div class="tbpl-popup"><b>${mapEsc(r.sampleId||'Sample')}</b><div>${mapEsc(r.location||'Location not specified')} · ${mapEsc(r.pincode||'No pincode')}</div><p><strong>${badge}</strong>${approx?' · Approximate pincode location':''}</p><div>${mapEsc(r.testingDate||'Date unavailable')} · ${mapEsc(r.waterSource||'Source unavailable')}</div>${results?`<table>${results}</table>`:''}<small>GPS: ${approx?'Not available; pincode geocoded':(r.gps?.accuracy?`±${Math.round(r.gps.accuracy)} m`:'Coordinates saved')}</small></div>`;
  }
  async function geocodePincode(r){
    if(!r.pincode||!/^\d{6}$/.test(String(r.pincode)))return null;
    try{
      const q=encodeURIComponent(`${r.pincode}, India`);
      const res=await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&country=India&postalcode=${encodeURIComponent(r.pincode)}&limit=1`);
      if(!res.ok)return null;const data=await res.json();
      if(data[0])return [Number(data[0].lat),Number(data[0].lon)];
    }catch(_){}
    return null;
  }
  async function renderWaterMap(){
    const host=$('tbplMap');if(!host)return;
    $('mapMessage').textContent='Loading saved test records…';
    tbplMapRecords=await getMapRecords();
    $('mapDataCount').textContent=`${tbplMapRecords.length} saved sample${tbplMapRecords.length===1?'':'s'}`;
    if(!window.L){host.innerHTML='<div class="map-loading">Map library could not load. Connect to the internet and refresh this page.</div>';$('mapMessage').textContent='The map uses OpenStreetMap tiles and requires an internet connection.';return}
    if(!tbplLeafletMap){host.innerHTML='';tbplLeafletMap=L.map(host,{scrollWheelZoom:true}).setView([20.5937,78.9629],5);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(tbplLeafletMap);tbplMapLayer=L.layerGroup().addTo(tbplLeafletMap)}
    setTimeout(()=>tbplLeafletMap.invalidateSize(),100);
    const param=$('mapParameter').value,source=$('mapSource').value,statusFilter=$('mapStatus').value,period=$('mapPeriod').value,search=$('mapSearch').value.trim().toLowerCase();
    const cutoff=period==='all'?0:Date.now()-Number(period)*86400000;
    const filtered=tbplMapRecords.filter(r=>{
      if(source!=='all'&&r.waterSource!==source)return false;
      if(statusFilter!=='all'&&mapStatus(r)!==statusFilter)return false;
      if(cutoff&&new Date(r.testingDate||r.savedAt||0).getTime()<cutoff)return false;
      if(search&&!`${r.pincode||''} ${r.location||''} ${r.sampleId||''}`.toLowerCase().includes(search))return false;
      if(param!=='all'&&!(r.results||[]).some(x=>x.parameter.toLowerCase()===param.toLowerCase()))return false;
      return true;
    });
    tbplMapLayer.clearLayers();const bounds=[];
    for(const r of filtered){
      let coords=recordCoords(r),approx=false;
      if(!coords){coords=await geocodePincode(r);approx=!!coords}
      if(!coords)continue;
      const st=mapStatus(r),color=st==='review'?'#d69a32':st==='within'?'#26845b':'#7d8990';
      const marker=L.circleMarker(coords,{radius:8,color:'#fff',weight:2,fillColor:color,fillOpacity:.95});
      marker.bindPopup(mapPopup(r,approx),{maxWidth:330});marker.addTo(tbplMapLayer);bounds.push(coords);
    }
    if(bounds.length)tbplLeafletMap.fitBounds(bounds,{padding:[35,35],maxZoom:13});
    $('mapMessage').textContent=`Showing ${bounds.length} mapped location(s) from ${filtered.length} matching record(s). ${filtered.length-bounds.length} record(s) have no usable GPS or geocoded pincode. Pincode positions are approximate.`;
  }
  ['mapParameter','mapSource','mapStatus','mapPeriod'].forEach(id=>$(id)?.addEventListener('change',renderWaterMap));
  $('mapSearch')?.addEventListener('input',()=>{clearTimeout(window.tbplMapSearchTimer);window.tbplMapSearchTimer=setTimeout(renderWaterMap,350)});
  function renderProfiles(){$('profileList').innerHTML=profiles.map(p=>`<div class="profile-item ${activeEditor===p.id?'selected':''}" data-profile="${esc(p.id)}"><b>${esc(p.manufacturer)} · ${esc(p.model)}</b><small>${p.parameters.length} parameters · ${p.parameters.reduce((n,x)=>n+x.levels.length,0)} levels</small></div>`).join('');document.querySelectorAll('[data-profile]').forEach(el=>el.addEventListener('click',()=>{activeEditor=el.dataset.profile;renderProfiles();renderEditor()}))}
  function renderEditor(){const p=profiles.find(x=>x.id===activeEditor);if(!p){$('profileEditor').textContent='Select a profile or create a new one.';return}$('profileEditor').innerHTML=`<label>Manufacturer<input class="editor-input" id="editManufacturer" value="${esc(p.manufacturer)}"></label><label>Model<input class="editor-input" id="editModel" value="${esc(p.model)}"></label><label>Notes<textarea class="editor-input" id="editNotes" rows="2">${esc(p.notes||'')}</textarea></label><div id="paramEditor">${p.parameters.map((param,i)=>`<div class="editor-param"><b>${esc(param.name)} (${esc(param.unit)})</b>${param.levels.map((lv,j)=>`<div class="editor-level"><input class="editor-input" data-p="${i}" data-l="${j}" data-k="0" value="${esc(lv[0])}" aria-label="Concentration"><input class="editor-input" data-p="${i}" data-l="${j}" data-k="1" value="${esc(lv[1])}" aria-label="Hex colour"><input type="color" class="editor-input colour-input" data-p="${i}" data-l="${j}" data-k="1" value="${esc(lv[1])}"></div>`).join('')}<button class="btn small ghost add-level" data-p="${i}">＋ Add level</button></div>`).join('')}</div><div class="toolbar"><button class="btn primary" id="saveProfile">Save profile</button><button class="btn secondary" id="deleteProfile">Delete profile</button></div>`;
    $('profileEditor').querySelectorAll('input[data-k="1"]').forEach(inp=>inp.addEventListener('input',()=>{const peer=inp.parentElement.querySelector('input[type=color]');peer.value=/^#[0-9a-f]{6}$/i.test(inp.value)?inp.value:'#ffffff'}));$('profileEditor').querySelectorAll('input[type=color]').forEach(inp=>inp.addEventListener('input',()=>{inp.parentElement.querySelector('input[data-k="1"]').value=inp.value}));
    $('profileEditor').querySelectorAll('.add-level').forEach(b=>b.addEventListener('click',()=>{p.parameters[+b.dataset.p].levels.push(['new','#ffffff']);renderEditor()}));
    $('saveProfile').addEventListener('click',()=>{p.manufacturer=$('editManufacturer').value;p.model=$('editModel').value;p.notes=$('editNotes').value;$('paramEditor').querySelectorAll('input[data-k="0"]').forEach(inp=>p.parameters[+inp.dataset.p].levels[+inp.dataset.l][0]=inp.value);$('paramEditor').querySelectorAll('input[data-k="1"]').forEach(inp=>p.parameters[+inp.dataset.p].levels[+inp.dataset.l][1]=inp.value);ChartManager.save(profiles);populateProfiles();renderProfiles();alert('Reference profile saved.')});
    $('deleteProfile').addEventListener('click',()=>{if(profiles.length===1){alert('At least one profile must remain.');return}if(confirm('Delete this profile?')){profiles=profiles.filter(x=>x.id!==p.id);ChartManager.save(profiles);if(window.TBPLApi)TBPLApi.deleteProfile(p.id).catch(err=>console.warn('Profile delete backend sync failed:',err.message));activeEditor=null;populateProfiles();renderProfiles();renderEditor()}});
  }
  $('newProfile').addEventListener('click',()=>{const p={id:'profile-'+Date.now(),manufacturer:'New manufacturer',model:'New strip model',notes:'Enter exact chart details and units.',parameters:[{name:'Parameter 1',unit:'ppm',levels:[['0','#ffffff'],['1','#aaaaaa']]}]};profiles.push(p);ChartManager.save(profiles);activeEditor=p.id;renderProfiles();renderEditor()});
  populateProfiles();if(window.TBPLApi)TBPLApi.listProfiles().then(({data})=>{if(data&&data.length){profiles=data;localStorage.setItem('tbplStripProfiles_aquarium7in1_v2',JSON.stringify(profiles));selectedProfile=profiles[0];populateProfiles();renderProfiles() }else{profiles.forEach(p=>TBPLApi.saveProfile(p).catch(err=>console.warn('Initial profile sync skipped:',err.message)))}}).catch(err=>console.warn('Chart profile backend unavailable:',err.message));clearResults();
})();