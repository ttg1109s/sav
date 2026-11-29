/**
 * service/youtube-source.js — nguồn YouTube độc lập cho Audivis.
 * Không tải/giải mã luồng YouTube; phát bằng YouTube IFrame embed.
 * Metadata video lấy từ oEmbed; playlist URL được lưu như nguồn playlist (không enumerate playlist items).
 * Audio visualizer capture dùng getDisplayMedia audio — yêu cầu người dùng chia sẻ tab có âm thanh,
 * và là visualizer riêng vì iframe YouTube không cung cấp PCM cho Web Audio.
 */
(function initYoutubeSource() {
    const STORAGE_KEY = 'audivis.youtube.sources.v1';
    let items = [];
    let currentIndex = -1;
    let captureStream = null;
    let audioContext = null;
    let analyser = null;
    let captureSource = null;
    let raf = 0;
    let overlay = null;

    function parseUrl(raw) {
        let url;
        try { url = new URL(String(raw).trim()); } catch (_) { return null; }
        const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '');
        if (!['youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host) && !host.endsWith('.youtube.com')) return null;
        const videoId = host === 'youtu.be' ? url.pathname.slice(1) : (url.searchParams.get('v') || (url.pathname.match(/\/(?:shorts|embed|live)\/([^/?]+)/) || [])[1] || '');
        const playlistId = url.searchParams.get('list') || '';
        if (videoId && /^[\w-]{11}$/.test(videoId)) return {kind:'video', id:videoId, playlistId, url:'https://www.youtube.com/watch?v='+videoId+(playlistId?'&list='+encodeURIComponent(playlistId):'')};
        if (playlistId && /^[\w-]+$/.test(playlistId)) return {kind:'playlist', id:playlistId, url:'https://www.youtube.com/playlist?list='+encodeURIComponent(playlistId)};
        return null;
    }
    function read() {
        try { const parsed=JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]'); return Array.isArray(parsed)?parsed:[]; } catch(_) { return []; }
    }
    function save() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); } catch(e) { console.warn('[youtube] localStorage save failed',e); } }
    function esc(s) { return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
    async function metadata(parsed) {
        if(parsed.kind==='playlist') return {title:'YouTube playlist · '+parsed.id, channel:'YouTube Playlist',thumbnail:''};
        try {
            const res=await fetch('https://www.youtube.com/oembed?url='+encodeURIComponent(parsed.url)+'&format=json');
            if(!res.ok) throw new Error('oEmbed '+res.status);
            const data=await res.json();
            return {title:data.title||parsed.id,channel:data.author_name||'YouTube',thumbnail:data.thumbnail_url||''};
        } catch(_) { return {title:'YouTube video · '+parsed.id,channel:'YouTube',thumbnail:'https://i.ytimg.com/vi/'+parsed.id+'/hqdefault.jpg'}; }
    }
    function embedUrl(item) {
        if(item.kind==='playlist') return 'https://www.youtube-nocookie.com/embed/videoseries?list='+encodeURIComponent(item.id)+'&autoplay=1&enablejsapi=1&origin='+encodeURIComponent(location.origin);
        return 'https://www.youtube-nocookie.com/embed/'+encodeURIComponent(item.id)+'?autoplay=1&controls=1&enablejsapi=1&origin='+encodeURIComponent(location.origin)+(item.playlistId?'&list='+encodeURIComponent(item.playlistId):'');
    }
    function renderList() {
        const list=overlay?.querySelector('#yt-source-list'); if(!list) return;
        list.innerHTML=items.map((it,i)=>'<button data-yt-play="'+i+'" class="flex items-center gap-3 text-left rounded-xl p-2 w-full '+(i===currentIndex?'bg-red-500/15':'hover:bg-white/5')+'"><img class="w-12 h-9 object-cover rounded" src="'+esc(it.thumbnail||'https://i.ytimg.com/vi/'+it.id+'/mqdefault.jpg')+'" alt=""><span class="min-w-0 flex-1"><span class="block text-sm truncate">'+esc(it.title)+'</span><span class="block text-xs opacity-60">'+esc(it.channel||it.kind)+'</span></span><span class="text-xs opacity-60">'+(it.kind==='playlist'?'Playlist':'Video')+'</span><span data-yt-remove="'+i+'" class="px-2 py-1 text-red-400">×</span></button>').join('') || '<p class="opacity-60 text-sm text-center py-4">Chưa có nguồn YouTube.</p>';
    }
    function play(index) {
        if(index<0||index>=items.length) return;
        currentIndex=index; renderList();
        const player=overlay.querySelector('#yt-source-player');
        player.src=embedUrl(items[index]);
        overlay.querySelector('#yt-source-now').textContent=items[index].title;
    }
    function close() { stopCapture(); overlay?.remove(); overlay=null; }
    function stopCapture() {
        cancelAnimationFrame(raf); raf=0;
        if(captureStream) captureStream.getTracks().forEach(t=>t.stop());
        captureStream=null;
        try { captureSource?.disconnect(); analyser?.disconnect(); } catch(_) {}
        captureSource=null; analyser=null;
        if(audioContext) audioContext.close().catch(()=>{}); audioContext=null;
        const btn=overlay?.querySelector('#yt-source-capture');
        if(btn) btn.textContent='Visualizer: chia sẻ âm thanh tab';
    }
    function drawCapture() {
        const canvas=overlay?.querySelector('#yt-source-viz'); if(!canvas||!analyser)return;
        const ctx=canvas.getContext('2d'); const data=new Uint8Array(analyser.frequencyBinCount);
        function frame(){ if(!analyser||!canvas.isConnected)return; analyser.getByteFrequencyData(data); ctx.clearRect(0,0,canvas.width,canvas.height); const n=48,step=canvas.width/n; for(let i=0;i<n;i++){const v=data[Math.floor(i*data.length/n)]/255; const h=Math.max(2,v*canvas.height); ctx.fillStyle='hsl('+Math.round(340-i*1.5)+' 85% 60%)'; ctx.fillRect(i*step,canvas.height-h,step-2,h);} raf=requestAnimationFrame(frame); }
        frame();
    }
    async function startCapture() {
        if(!navigator.mediaDevices?.getDisplayMedia){alert('Trình duyệt không hỗ trợ chia sẻ âm thanh tab.');return;}
        try {
            captureStream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true});
            const audioTracks=captureStream.getAudioTracks();
            if(!audioTracks.length){stopCapture();alert('Bạn cần chọn chia sẻ Tab và bật “Share tab audio”.');return;}
            audioContext=new (window.AudioContext||window.webkitAudioContext)();
            analyser=audioContext.createAnalyser(); analyser.fftSize=1024; analyser.smoothingTimeConstant=.8;
            captureSource=audioContext.createMediaStreamSource(new MediaStream(audioTracks));
            captureSource.connect(analyser);
            // Không nối analyser ra speakers để tránh echo/feedback.
            overlay.querySelector('#yt-source-capture').textContent='Dừng Visualizer capture';
            drawCapture();
            captureStream.getTracks().forEach(track=>track.addEventListener('ended',stopCapture,{once:true}));
        } catch(err){stopCapture();console.warn('[youtube] capture cancelled/failed',err);}
    }
    function open() {
        if(overlay)return;
        overlay=document.createElement('div');
        overlay.id='yt-source-overlay';
        overlay.className='fixed inset-0 z-[130] flex flex-col bg-black/95 text-white';
        overlay.innerHTML='<div class="flex items-center justify-between px-4 py-3 border-b border-white/10"><div><strong>YouTube Source</strong><div id="yt-source-now" class="text-xs opacity-60 mt-1">Chọn hoặc thêm video</div></div><button id="yt-source-close" class="text-2xl px-3" aria-label="Close">×</button></div><div class="flex-1 overflow-y-auto p-4"><div class="max-w-4xl mx-auto grid gap-4"><div class="flex gap-2"><input id="yt-source-url" type="url" placeholder="Dán link video hoặc playlist YouTube" class="flex-1 min-w-0 bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-sm"><button id="yt-source-add" class="bg-red-600 rounded-xl px-4 py-2 text-sm font-semibold">Thêm</button></div><div class="aspect-video bg-black rounded-xl overflow-hidden"><iframe id="yt-source-player" class="w-full h-full" title="YouTube player" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div><div class="flex gap-2"><button id="yt-source-prev" class="flex-1 border border-white/20 rounded-xl py-2">‹ Trước</button><button id="yt-source-next" class="flex-1 border border-white/20 rounded-xl py-2">Tiếp ›</button><button id="yt-source-capture" class="flex-1 border border-white/20 rounded-xl py-2 text-xs">Visualizer: chia sẻ âm thanh tab</button></div><canvas id="yt-source-viz" width="960" height="100" class="w-full h-24 rounded-lg bg-white/5"></canvas><p class="text-xs opacity-60">Visualizer capture là mô-đun riêng. YouTube iframe không cung cấp PCM trực tiếp cho Audivis; capture yêu cầu chia sẻ tab có âm thanh và quyền trình duyệt.</p><h3 class="font-semibold">Thư viện YouTube</h3><div id="yt-source-list" class="grid gap-1"></div></div></div>';
        document.body.appendChild(overlay);
        items=read();renderList();
        overlay.querySelector('#yt-source-close').onclick=close;
        overlay.querySelector('#yt-source-add').onclick=async()=>{
            const parsed=parseUrl(overlay.querySelector('#yt-source-url').value);
            if(!parsed){alert('URL YouTube không hợp lệ.');return;}
            if(items.some(x=>x.kind===parsed.kind&&x.id===parsed.id)){alert('Nguồn này đã có trong thư viện.');return;}
            const meta=await metadata(parsed);
            items.push({...parsed,...meta,addedAt:Date.now()});save();renderList();
            overlay.querySelector('#yt-source-url').value='';
            if(currentIndex<0)play(items.length-1);
        };
        overlay.querySelector('#yt-source-list').onclick=e=>{
            const remove=e.target.closest('[data-yt-remove]');
            if(remove){e.stopPropagation();const i=Number(remove.dataset.ytRemove);items.splice(i,1);if(i===currentIndex)currentIndex=-1;else if(i<currentIndex)currentIndex--;save();renderList();if(currentIndex<0)overlay.querySelector('#yt-source-player').src='';return;}
            const playBtn=e.target.closest('[data-yt-play]');if(playBtn)play(Number(playBtn.dataset.ytPlay));
        };
        overlay.querySelector('#yt-source-prev').onclick=()=>play((currentIndex-1+items.length)%items.length);
        overlay.querySelector('#yt-source-next').onclick=()=>play((currentIndex+1)%items.length);
        overlay.querySelector('#yt-source-capture').onclick=()=>captureStream?stopCapture():startCapture();
        if(items.length)play(currentIndex>=0?currentIndex:0);
    }
    function attachButton() {
        const header=document.querySelector('#playlist-view .flex.justify-between.items-center');
        if(!header||header.querySelector('#btn-youtube-source'))return;
        const button=document.createElement('button');button.id='btn-youtube-source';button.type='button';button.title='YouTube Source';button.className='transition-colors';button.innerHTML='<svg viewBox="0 0 24 24" class="w-6 h-6" aria-hidden="true"><path fill="#f33" d="M23 7.1a3 3 0 0 0-2.1-2.1C19 4.5 12 4.5 12 4.5s-7 0-8.9.5A3 3 0 0 0 1 7.1 31 31 0 0 0 .5 12a31 31 0 0 0 .5 4.9 3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 23.5 12a31 31 0 0 0-.5-4.9Z"/><path fill="#fff" d="m9.5 8.5 6 3.5-6 3.5z"/></svg>';
        button.onclick=open;header.querySelector('.flex.items-center.gap-5')?.appendChild(button);
    }
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',attachButton,{once:true});else attachButton();
    window.audivisYoutubeSource={open,parseUrl};
})();
