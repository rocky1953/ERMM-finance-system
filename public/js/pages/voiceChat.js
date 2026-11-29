/**
 * AI 語音助手 —— 純自由對話（不帶財務 RAG），可用「文字」或「語音」與系統預設 LLM 對話
 * 對應後端：/api/voice/*
 *   GET  /status   → 就緒狀態
 *   POST /chat     → 多輪對話
 *   POST /asr      → 音訊(base64 wav) → 文字
 *   POST /tts      → 文字 → 音訊(base64 mp3)
 */
const VC_L = (zh, tw, en) => ({ 'zh-CN': zh, 'zh-TW': tw, en }[I18N.lang] ?? zh);
const VC_STORE_KEY = 'voiceChat_history_v1';
const VC_LANG_KEY = 'voiceChat_autoread';

let VC_msgs = [];          // [{role:'user'|'assistant', text}]
let VC_autoRead = false;
let VC_status = { llmReady: false, ttsReady: false, asrReady: false, provider: null };
let VC_recorder = null;    // {stream, mediaRecorder, chunks}
let VC_audio = null;       // currently playing Audio

function vcStoreSave() {
    try { localStorage.setItem(VC_STORE_KEY, JSON.stringify(VC_msgs.slice(-40))); } catch (_) {}
}
function vcStoreLoad() {
    try { VC_msgs = JSON.parse(localStorage.getItem(VC_STORE_KEY) || '[]'); } catch (_) { VC_msgs = []; }
    if (!Array.isArray(VC_msgs)) VC_msgs = [];
    VC_autoRead = localStorage.getItem(VC_LANG_KEY) === '1';
}

function vcPlayBase64(b64) {
    if (VC_audio) { try { VC_audio.pause(); } catch (_) {} VC_audio = null; }
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: 'audio/mpeg' });
    const url = URL.createObjectURL(blob);
    VC_audio = new Audio(url);
    VC_audio.onended = () => { URL.revokeObjectURL(url); VC_audio = null; };
    VC_audio.onerror = () => { URL.revokeObjectURL(url); VC_audio = null; UI.toast(VC_L('播放失敗', '播放失敗', 'Playback failed'), 'error'); };
    const p = VC_audio.play();
    if (p && p.catch) p.catch(() => UI.toast(VC_L('瀏覽器封鎖自動播放，請點擊 🔊', '瀏覽器封鎖自動播放，請點擊 🔊', 'Autoplay blocked, click 🔊'), 'error'));
}

async function vcSpeak(text, idx) {
    if (!VC_status.ttsReady) { UI.toast(VC_L('尚未設定 TTS（請至系統碼表管理填入 TTS_2_0 金鑰）', '尚未設定 TTS（請至系統碼表管理填入 TTS_2_0 金鑰）', 'TTS not configured'), 'error'); return; }
    const btn = document.getElementById('vc_speak_' + idx);
    if (btn) { btn.disabled = true; btn.textContent = '⏳'; }
    try {
        const r = await API.post('/api/voice/tts', { text });
        if (r.success && r.data && r.data.audio_base64) {
            vcPlayBase64(r.data.audio_base64);
        } else {
            UI.toast(r.message || VC_L('語音合成失敗', '語音合成失敗', 'TTS failed'), 'error');
        }
    } catch (e) { UI.toast(e.message || VC_L('語音合成失敗', '語音合成失敗', 'TTS failed'), 'error'); }
    finally { if (btn) { btn.disabled = false; btn.textContent = '🔊'; } }
}

function vcRender() {
    const box = document.getElementById('vc_messages');
    if (!box) return;
    box.innerHTML = '';
    VC_msgs.forEach((m, i) => {
        const row = document.createElement('div');
        row.className = 'vc-msg ' + (m.role === 'user' ? 'vc-me' : 'vc-ai');
        const bubble = document.createElement('div');
        bubble.className = 'vc-bubble';
        bubble.textContent = m.text || '';
        row.appendChild(bubble);
        if (m.role === 'assistant') {
            const act = document.createElement('div');
            act.className = 'vc-actions';
            const btn = document.createElement('button');
            btn.className = 'btn btn-sm';
            btn.id = 'vc_speak_' + i;
            btn.textContent = '🔊';
            btn.title = VC_L('朗讀', '朗讀', 'Read aloud');
            btn.disabled = !VC_status.ttsReady;
            btn.onclick = () => vcSpeak(m.text, i);
            act.appendChild(btn);
            row.appendChild(act);
        }
        box.appendChild(row);
    });
    box.scrollTop = box.scrollHeight;
    document.getElementById('vc_count').textContent = VC_msgs.length;
}

async function vcRefreshStatus() {
    try {
        const r = await API.get('/api/voice/status');
        if (r.success && r.data) VC_status = r.data;
    } catch (_) {}
    const dot = (ready, label) => `<span style="margin-right:10px;color:${ready ? '#27ae60' : '#bbb'}">● ${label}</span>`;
    const el = document.getElementById('vc_status');
    if (el) el.innerHTML =
        dot(VC_status.llmReady, VC_L('LLM', 'LLM', 'LLM') + (VC_status.provider ? ':' + VC_status.provider : '')) +
        dot(VC_status.asrReady, 'ASR') +
        dot(VC_status.ttsReady, 'TTS');
    const mic = document.getElementById('vc_mic');
    if (mic) mic.disabled = !VC_status.asrReady;
    const ar = document.getElementById('vc_autoread');
    if (ar) ar.checked = VC_autoRead && VC_status.ttsReady;
    vcRender();
}

async function vcSend(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return;
    if (!VC_status.llmReady) { UI.toast(VC_L('尚未設定預設 LLM 服務商', '尚未設定預設 LLM 服務商', 'No default LLM provider'), 'error'); return; }
    setVal('vc_input', '');
    VC_msgs.push({ role: 'user', text });
    vcRender();
    // 顯示「思考中」
    const box = document.getElementById('vc_messages');
    const think = document.createElement('div'); think.className = 'vc-msg vc-ai';
    think.innerHTML = '<div class="vc-bubble vc-think">…</div>'; box.appendChild(think); box.scrollTop = box.scrollHeight;
    try {
        const r = await API.post('/api/voice/chat', { lang: I18N.lang, messages: VC_msgs.slice(-20).map(m => ({ role: m.role, content: m.text })) });
        think.remove();
        if (r.success && r.data) {
            VC_msgs.push({ role: 'assistant', text: r.data.answer || '' });
            vcStoreSave(); vcRender();
            if (VC_autoRead && VC_status.ttsReady) {
                const idx = VC_msgs.length - 1;
                setTimeout(() => vcSpeak(VC_msgs[idx].text, idx), 300);
            }
        } else {
            UI.toast(r.message || VC_L('LLM 回覆失敗', 'LLM 回覆失敗', 'LLM failed'), 'error');
        }
    } catch (e) {
        think.remove();
        UI.toast(e.message || VC_L('LLM 回覆失敗', 'LLM 回覆失敗', 'LLM failed'), 'error');
    }
}

// ---------- 錄音：MediaRecorder → 解碼 → 重取樣 16k → WAV(base64) → /asr ----------
function vcDownsample(buffer, targetRate) {
    if (buffer.sampleRate === targetRate) return buffer.getChannelData(0);
    const src = buffer.getChannelData(0);
    const ratio = buffer.sampleRate / targetRate;
    const out = new Float32Array(Math.round(src.length / ratio));
    for (let i = 0; i < out.length; i++) {
        const idx = Math.floor(i * ratio);
        out[i] = src[Math.min(idx, src.length - 1)];
    }
    return out;
}
function vcEncodeWav(samples, sampleRate) {
    const buf = new ArrayBuffer(44 + samples.length * 2);
    const dv = new DataView(buf);
    const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    writeStr(0, 'RIFF'); dv.setUint32(4, 36 + samples.length * 2, true); writeStr(8, 'WAVE');
    writeStr(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sampleRate, true); dv.setUint32(28, sampleRate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    writeStr(36, 'data'); dv.setUint32(40, samples.length * 2, true);
    let off = 44;
    for (let i = 0; i < samples.length; i++, off += 2) {
        let s = Math.max(-1, Math.min(1, samples[i]));
        dv.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Blob([buf], { type: 'audio/wav' });
}
function vcBlobToBase64(blob) {
    return new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => { const r = fr.result; resolve(r.split(',')[1] || r); };
        fr.onerror = reject;
        fr.readAsDataURL(blob);
    });
}

async function vcMicStart() {
    if (VC_recorder) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        UI.toast(VC_L('此瀏覽器不支援麥克風錄音（需 Chrome/Edge 且為 https 或 localhost）', '此瀏覽器不支援麥克風錄音（需 Chrome/Edge 且為 https 或 localhost）', 'Mic recording not supported'), 'error');
        return;
    }
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mr = new MediaRecorder(stream);
        const chunks = [];
        mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        mr.onstop = async () => {
            const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
            stream.getTracks().forEach(t => t.stop());
            VC_recorder = null;
            const micBtn = document.getElementById('vc_mic');
            if (micBtn) { micBtn.classList.remove('rec'); micBtn.textContent = '🎤'; }
            try {
                UI.toast(VC_L('辨識中…', '辨識中…', 'Recognizing…'), 'info');
                const arrayBuf = await blob.arrayBuffer();
                const ctx = new (window.AudioContext || window.webkitAudioContext)();
                const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
                const samples = vcDownsample(decoded, 16000);
                const wav = vcEncodeWav(samples, 16000);
                const b64 = await vcBlobToBase64(wav);
                const r = await API.post('/api/voice/asr', { audio_base64: b64 });
                if (r.success && r.data) {
                    const txt = (r.data.text || '').trim();
                    if (txt) { setVal('vc_input', txt); }
                    else { UI.toast(VC_L('未辨識到語音內容', '未辨識到語音內容', 'No speech recognized'), 'error'); }
                } else {
                    UI.toast(r.message || VC_L('語音辨識失敗', '語音辨識失敗', 'ASR failed'), 'error');
                }
            } catch (e) {
                UI.toast(e.message || VC_L('語音辨識失敗', '語音辨識失敗', 'ASR failed'), 'error');
            }
        };
        mr.start();
        VC_recorder = { stream, mediaRecorder: mr, chunks };
        const micBtn = document.getElementById('vc_mic');
        if (micBtn) { micBtn.classList.add('rec'); micBtn.textContent = '⏹'; }
        UI.toast(VC_L('開始錄音，再次點擊停止', '開始錄音，再次點擊停止', 'Recording… click again to stop'), 'info');
    } catch (e) {
        VC_recorder = null;
        UI.toast(VC_L('無法存取麥克風，請檢查瀏覽器權限（需 https 或 localhost）', '無法存取麥克風，請檢查瀏覽器權限（需 https 或 localhost）', 'Mic access denied'), 'error');
    }
}
function vcMicStop() {
    if (VC_recorder && VC_recorder.mediaRecorder && VC_recorder.mediaRecorder.state !== 'inactive') {
        VC_recorder.mediaRecorder.stop();
    }
}
function vcMicToggle() {
    if (VC_recorder) vcMicStop(); else vcMicStart();
}

// ---------- 通用麥克風：錄音 → ASR → 寫入指定輸入框（供 AI 問答等頁面重用）----------
let VC_micTo = null;   // { mediaRecorder, inputId, btn }

function vcMicSetBtn(btn, recording) {
    if (!btn) return;
    if (recording) {
        btn.dataset.prevBg = btn.style.background || '';
        btn.textContent = '⏹';
        btn.style.background = '#e74c3c';
        btn.style.color = '#fff';
        btn.style.borderColor = '#e74c3c';
    } else {
        btn.textContent = '🎤';
        btn.style.background = btn.dataset.prevBg || '';
        btn.style.color = '';
        btn.style.borderColor = '';
    }
}

async function vcRecordTo(inputId, btnEl) {
    // 錄音中 → 停止
    if (VC_micTo) {
        try { VC_micTo.mediaRecorder.stop(); } catch (_) {}
        return;
    }
    if (!VC_status.asrReady) {
        try { const r = await API.get('/api/voice/status'); if (r.success && r.data) VC_status = r.data; } catch (_) {}
    }
    if (!VC_status.asrReady) {
        UI.toast(t('aiqa.asr_not_ready') || VC_L('尚未設定語音辨識（ASR）', '尚未設定語音辨識（ASR）', 'Speech recognition (ASR) is not configured'), 'error');
        return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        UI.toast(VC_L('此瀏覽器不支援麥克風錄音（需 Chrome/Edge 且為 https 或 localhost）', '此瀏覽器不支援麥克風錄音（需 Chrome/Edge 且為 https 或 localhost）', 'Mic recording not supported'), 'error');
        return;
    }
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mr = new MediaRecorder(stream);
        const chunks = [];
        VC_micTo = { mediaRecorder: mr, inputId, btn: btnEl };
        mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        mr.onstop = async () => {
            const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
            stream.getTracks().forEach(x => x.stop());
            const targetId = VC_micTo ? VC_micTo.inputId : inputId;
            const targetBtn = VC_micTo ? VC_micTo.btn : btnEl;
            VC_micTo = null;
            vcMicSetBtn(targetBtn, false);
            try {
                UI.toast(t('aiqa.mic_recognizing') || VC_L('語音辨識中…', '語音辨識中…', 'Recognizing…'), 'info');
                const arrayBuf = await blob.arrayBuffer();
                const ctx = new (window.AudioContext || window.webkitAudioContext)();
                const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
                const b64 = await vcBlobToBase64(vcEncodeWav(vcDownsample(decoded, 16000), 16000));
                const r = await API.post('/api/voice/asr', { audio_base64: b64 });
                if (r.success && r.data) {
                    const txt = (r.data.text || '').trim();
                    if (txt) {
                        const inp = document.getElementById(targetId);
                        if (inp) { inp.value = txt; inp.focus(); }
                        UI.toast(t('aiqa.mic_done') || VC_L('已轉為文字，可編輯後查詢', '已轉為文字，可編輯後查詢', 'Converted to text — edit then ask'), 'success');
                    } else {
                        UI.toast(t('aiqa.mic_no_speech') || VC_L('未辨識到語音內容', '未辨識到語音內容', 'No speech recognized'), 'error');
                    }
                } else {
                    UI.toast(r.message || t('aiqa.mic_fail') || VC_L('語音辨識失敗', '語音辨識失敗', 'Speech recognition failed'), 'error');
                }
            } catch (e) {
                UI.toast(e.message || t('aiqa.mic_fail') || VC_L('語音辨識失敗', '語音辨識失敗', 'Speech recognition failed'), 'error');
            }
        };
        mr.start();
        vcMicSetBtn(btnEl, true);
        UI.toast(t('aiqa.mic_recording') || VC_L('錄音中，再次點擊停止', '錄音中，再次點擊停止', 'Recording… click again to stop'), 'info');
    } catch (e) {
        VC_micTo = null;
        vcMicSetBtn(btnEl, false);
        UI.toast(VC_L('無法存取麥克風，請檢查瀏覽器權限（需 https 或 localhost）', '無法存取麥克風，請檢查瀏覽器權限（需 https 或 localhost）', 'Mic access denied'), 'error');
    }
}

registerPage('voiceChat', async (c) => {
    vcStoreLoad();
    c.innerHTML = `
    <style>
    .vc-card{display:flex;flex-direction:column;height:calc(100vh - 160px);min-height:420px;}
    .vc-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;}
    .vc-head h2{margin:0;font-size:1.05em;}
    .vc-status{font-size:11px;color:#666;}
    .vc-spacer{flex:1;}
    .vc-messages{flex:1;overflow-y:auto;border:1px solid #eee;border-radius:8px;padding:12px;background:#fafbfc;}
    .vc-msg{display:flex;flex-direction:column;margin-bottom:10px;max-width:80%;}
    .vc-me{align-items:flex-end;margin-left:auto;}
    .vc-ai{align-items:flex-start;margin-right:auto;}
    .vc-bubble{padding:9px 13px;border-radius:12px;line-height:1.5;white-space:pre-wrap;word-break:break-word;font-size:14px;}
    .vc-me .vc-bubble{background:#3498db;color:#fff;border-bottom-right-radius:3px;}
    .vc-ai .vc-bubble{background:#fff;border:1px solid #e3e6ea;border-bottom-left-radius:3px;}
    .vc-think{color:#aaa;font-style:italic;}
    .vc-actions{margin-top:4px;}
    .vc-bar{display:flex;gap:8px;margin-top:10px;align-items:center;}
    .vc-bar input{flex:1;padding:10px 12px;border:1px solid #ddd;border-radius:8px;font-size:14px;}
    .vc-mic{min-width:48px;font-size:18px;}
    .vc-mic.rec{background:#e74c3c !important;color:#fff;border-color:#e74c3c;animation:vcpulse 1.2s infinite;}
    @keyframes vcpulse{0%{box-shadow:0 0 0 0 rgba(231,76,60,.6)}70%{box-shadow:0 0 0 10px rgba(231,76,60,0)}100%{box-shadow:0 0 0 0 rgba(231,76,60,0)}}
    </style>
    <div class="card vc-card">
        <div class="vc-head">
            <h2>🎙️ ${t('page.voiceChat')}</h2>
            <span id="vc_status" class="vc-status"></span>
            <span class="vc-spacer"></span>
            <label style="font-size:12px;color:#555;cursor:pointer;">
                <input type="checkbox" id="vc_autoread" onchange="VoiceChat.setAutoRead(this.checked)"> ${t('voice.autoread')}
            </label>
            <button class="btn btn-sm" onclick="VoiceChat.refresh()">🔄 ${t('voice.refresh')}</button>
            <button class="btn btn-sm" onclick="VoiceChat.clear()">🗑 ${t('voice.clear')}</button>
        </div>
        <p style="font-size:11px;color:#999;margin:0 0 6px;">
            ${t('voice.hint')} · <span id="vc_count">0</span> ${t('voice.msgs')}
        </p>
        <div id="vc_messages" class="vc-messages"></div>
        <div class="vc-bar">
            <input id="vc_input" placeholder="${t('voice.placeholder')}" onkeydown="if(event.key==='Enter')VoiceChat.send()">
            <button id="vc_mic" class="btn vc-mic" title="${t('voice.mic')}" onclick="VoiceChat.mic()">🎤</button>
            <button class="btn btn-primary" onclick="VoiceChat.send()">${t('voice.send')} ▶</button>
        </div>
    </div>`;
    await vcRefreshStatus();
    vcRender();
});

window.VoiceChat = {
    send: () => vcSend(document.getElementById('vc_input')?.value || ''),
    mic: () => vcMicToggle(),
    refresh: () => vcRefreshStatus(),
    clear: () => { VC_msgs = []; vcStoreSave(); vcRender(); },
    setAutoRead: (v) => { VC_autoRead = !!v; localStorage.setItem(VC_LANG_KEY, VC_autoRead ? '1' : '0'); if (VC_autoRead && !VC_status.ttsReady) UI.toast(t('voice.ttsNotReady'), 'error'); },
    // 供其他頁面（如 AI 問答）復用：錄音辨識後把文字寫入指定輸入框
    recordTo: (inputId, btnEl) => vcRecordTo(inputId, btnEl),
};
