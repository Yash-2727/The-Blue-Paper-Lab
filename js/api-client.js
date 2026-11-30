/* TBPL backend bridge. If the API is offline, the app keeps its browser-local fallback. */
(function(){
  const API_BASE = window.TBPL_API_BASE || 'http://127.0.0.1:3000/api';
  async function request(path, options={}) {
    const response = await fetch(API_BASE + path, { ...options, headers:{'Content-Type':'application/json',...(options.headers||{})} });
    const body = await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(body.error || `API request failed (${response.status})`);
    return body;
  }
  window.TBPLApi={
    base:API_BASE,
    health:()=>request('/health'),
    listSamples:(params={})=>request('/samples?'+new URLSearchParams(params)),
    getSample:id=>request('/samples/'+encodeURIComponent(id)),
    saveSample:record=>request('/samples',{method:'POST',body:JSON.stringify(record)}),
    updateSample:(id,record)=>request('/samples/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify(record)}),
    deleteSample:id=>request('/samples/'+encodeURIComponent(id),{method:'DELETE'}),
    stats:()=>request('/stats'),
    exportSamples:()=>request('/export'),
    listProfiles:()=>request('/profiles'),
    saveProfile:profile=>request('/profiles',{method:'POST',body:JSON.stringify(profile)}),
    updateProfile:(id,profile)=>request('/profiles/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify(profile)}),
    deleteProfile:id=>request('/profiles/'+encodeURIComponent(id),{method:'DELETE'})
  };
})();
