export const dynamic = "force-dynamic";

/** Website widget: <script src="https://YOUR-APP/embed.js" data-agent="agent-link-name"></script> */
export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const js = `(function(){
  var s=document.currentScript; if(!s) return;
  var slug=s.getAttribute('data-agent'); if(!slug) return;
  var base=(s.getAttribute('data-host')||${JSON.stringify(origin)}).replace(/\\/$/,'');
  var color=s.getAttribute('data-color')||'#191712';
  var pos=(s.getAttribute('data-position')||'right')==='left'?'left':'right';
  var open=false;
  var btn=document.createElement('button');
  btn.setAttribute('aria-label','Chat with us');
  btn.style.cssText='position:fixed;bottom:20px;'+pos+':20px;width:60px;height:60px;border-radius:50%;border:0;cursor:pointer;z-index:2147483646;box-shadow:0 10px 30px rgba(0,0,0,.25);background:'+color+';color:#fff;display:flex;align-items:center;justify-content:center;transition:transform .2s';
  var chatIcon='<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  var xIcon='<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  btn.innerHTML=chatIcon;
  var frame=document.createElement('iframe');
  frame.src=base+'/a/'+encodeURIComponent(slug)+'?embed=1';
  frame.allow='microphone; autoplay';
  frame.title='Chat';
  frame.style.cssText='position:fixed;bottom:92px;'+pos+':20px;width:380px;max-width:calc(100vw - 40px);height:600px;max-height:calc(100vh - 120px);border:0;border-radius:18px;box-shadow:0 20px 60px rgba(0,0,0,.25);z-index:2147483647;display:none;background:#fff';
  btn.onclick=function(){open=!open;frame.style.display=open?'block':'none';btn.innerHTML=open?xIcon:chatIcon;};
  btn.onmouseenter=function(){btn.style.transform='scale(1.06)'};btn.onmouseleave=function(){btn.style.transform='scale(1)'};
  document.body.appendChild(frame);document.body.appendChild(btn);
})();`;
  return new Response(js, { headers: { "Content-Type": "application/javascript; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" } });
}
