/**
 * 豆包（火山引擎）TTS / ASR 語音服務（v3 大模型接口）
 * -------------------------------------------------------------
 * 2026-11 升級：豆包語音 2.0 音色（*_bigtts）與大模型 ASR 僅支援 v3 接口，
 *   舊版 v1/tts 不支援 2.0 音色、v2/asr 已遷移至 v3，故全面改走 v3。
 *
 * 認證（舊版控制台 app_id + access_token）：
 *   TTS HTTP Header : X-Api-App-Id / X-Api-Access-Key / X-Api-Resource-Id / X-Api-Request-Id
 *   ASR WS   Header : X-Api-App-Key / X-Api-Access-Key / X-Api-Resource-Id / X-Api-Connect-Id
 *
 * TTS：HTTP POST https://openspeech.bytedance.com/api/v3/tts/unidirectional
 *      → 回應為 chunked JSON 行流，每行 data 為 base64 音訊分片，需拼接解碼
 * ASR：WebSocket wss://openspeech.bytedance.com/api/v3/sauc/bigmodel_nostream
 *      → 二進位協定（幀格式與 v2 相同）：full client request（JSON）+ audio only（音訊 bytes）
 *      → 回應 payload JSON：code(0成功) / is_last_package / payload_msg.result[0].text
 *
 * 設定來源：cams_system_codes（直接查庫，繞過 1h 快取）
 *   TTS_2_0 : alpha1=app_id, alpha2=access_token, alpha3=voice, alpha4=resource_id(預設 seed-tts-2.0), number1=sample_rate(預設 24000)
 *   ASR_2_0 : alpha1=app_id, alpha2=access_token, alpha3=resource_id(預設 volc.seedasr.sauc.duration), number1=sample_rate(預設 16000)
 */
const WebSocket = require('ws');
const { randomUUID } = require('crypto');

const TTS_ENDPOINT = 'https://openspeech.bytedance.com/api/v3/tts/unidirectional';
const ASR_WS_URL = 'wss://openspeech.bytedance.com/api/v3/sauc/bigmodel_nostream';
const TTS_RESOURCE_ID_DEFAULT = 'seed-tts-2.0';
const TTS_RATE_DEFAULT = 24000;
const ASR_RESOURCE_ID_DEFAULT = 'volc.seedasr.sauc.duration';
const ASR_RATE_DEFAULT = 16000;
const WS_TIMEOUT_MS = 30000;

// code_type 別名相容（使用者可能命名為 TTS_2_0 / TTS 2.0 / TTS）
const TTS_TYPES = ['TTS_2_0', 'TTS 2.0', 'TTS'];
const ASR_TYPES = ['ASR_2_0', 'ASR 2.0', 'ASR'];

async function loadCodeConfig(pool, types) {
    const ph = types.map(() => '?').join(',');
    const legacyValue = types.includes('TTS_2_0') ? 'TTS' : 'ASR';
    const [rows] = await pool.execute(
        `SELECT code_type, code_value, value_description,
                value_number1, value_alpha1, value_alpha2, value_alpha3, value_alpha4
           FROM cams_system_codes
          WHERE inuse_flag='USE'
            AND (code_type IN (${ph}) OR (code_type='API_TYPE' AND code_value=?))
          ORDER BY (code_type='API_TYPE') ASC, FIELD(code_type, ${ph}), sort_order ASC, id ASC`,
        [...types, legacyValue, ...types]
    );
    // 取第一個同時具備 app_id 與 access_token 的碼值；獨立碼型優先於 API_TYPE 舊配置
    return rows.find(r => r.value_alpha1 && r.value_alpha2) || null;
}

function getTtsConfig(pool) { return loadCodeConfig(pool, TTS_TYPES); }
function getAsrConfig(pool) { return loadCodeConfig(pool, ASR_TYPES); }

function normalizeTts(row) {
    return {
        appId: String(row.value_alpha1),
        token: String(row.value_alpha2),
        voice: row.value_alpha3 || 'zh_female_qingxin',
        resourceId: row.value_alpha4 || TTS_RESOURCE_ID_DEFAULT,
        sampleRate: Number(row.value_number1) || TTS_RATE_DEFAULT,
    };
}
function normalizeAsr(row) {
    return {
        appId: String(row.value_alpha1),
        token: String(row.value_alpha2),
        resourceId: row.value_alpha3 || ASR_RESOURCE_ID_DEFAULT,
        sampleRate: Number(row.value_number1) || ASR_RATE_DEFAULT,
    };
}

/**
 * 文字轉語音 → 回傳 { buffer: Buffer, format: 'mp3', voice, resourceId }
 * v3 回應為 chunked JSON 行流，逐行取出 data(base64) 拼接後解碼。
 */
async function synthesize(pool, text, opts = {}) {
    const row = await getTtsConfig(pool);
    if (!row) {
        const err = new Error('TTS 未設定（請至系統碼表管理填入 TTS_2_0 的 app_id / access_token / voice）');
        err.code = 'TTS_NOT_CONFIGURED';
        throw err;
    }
    const cfg = normalizeTts(row);
    const body = {
        user: { uid: opts.uid || 'ermm' },
        namespace: 'BidirectionalTTS',
        req_params: {
            text: String(text || '').slice(0, 1000),
            speaker: opts.voice || cfg.voice,
            audio_params: {
                format: 'mp3',
                sample_rate: cfg.sampleRate,
            },
        },
    };
    const resp = await fetch(TTS_ENDPOINT, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Api-App-Id': cfg.appId,
            'X-Api-Access-Key': cfg.token,
            'X-Api-Resource-Id': cfg.resourceId,
            'X-Api-Request-Id': randomUUID(),
        },
        body: JSON.stringify(body),
    });
    if (!resp.ok) {
        const t = await resp.text().catch(() => '');
        const err = new Error(`TTS HTTP ${resp.status}: ${t.slice(0, 300)}`);
        err.code = 'TTS_HTTP_ERROR';
        throw err;
    }
    // 讀取 chunked 流，按行解析 JSON，拼接 base64 音訊
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    const audioParts = [];
    let lastErr = null;
    while (true) {
        const { done, value } = await reader.read();
        if (value) buf += decoder.decode(value, { stream: true });
        // 處理所有完整行
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, idx).trim();
            buf = buf.slice(idx + 1);
            if (!line) continue;
            try {
                const json = JSON.parse(line);
                if (json.code !== undefined && json.code !== 0 && json.code !== 20000000) {
                    lastErr = new Error(`TTS 失敗 code=${json.code} ${json.message || ''}`);
                    lastErr.code = 'TTS_API_ERROR';
                } else if (typeof json.data === 'string' && json.data) {
                    audioParts.push(Buffer.from(json.data, 'base64'));
                }
            } catch (_) { /* 忽略非 JSON 行 */ }
        }
        if (done) {
            const line = buf.trim();
            if (line) {
                try {
                    const json = JSON.parse(line);
                    if (json.code !== undefined && json.code !== 0 && json.code !== 20000000) {
                        lastErr = new Error(`TTS 失敗 code=${json.code} ${json.message || ''}`);
                        lastErr.code = 'TTS_API_ERROR';
                    } else if (typeof json.data === 'string' && json.data) {
                        audioParts.push(Buffer.from(json.data, 'base64'));
                    }
                } catch (_) {}
            }
            break;
        }
    }
    if (lastErr) throw lastErr;
    if (audioParts.length === 0) {
        const err = new Error('TTS 未回傳音訊資料');
        err.code = 'TTS_EMPTY';
        throw err;
    }
    return { buffer: Buffer.concat(audioParts), format: 'mp3', voice: cfg.voice, resourceId: cfg.resourceId };
}

// ---- ASR v3 二進位協定（幀格式與 v2 相同）----
function encodeFrame(messageType, flags, payload, serialization = 0) {
    const header = Buffer.alloc(4);
    header[0] = 0x11;                  // version=1, header_size=1 (×4 = 4 bytes)
    header[1] = ((messageType & 0x0f) << 4) | (flags & 0x0f);
    header[2] = ((serialization & 0x0f) << 4) | 0x00;   // compression = none
    header[3] = 0x00;                  // reserved
    const size = Buffer.alloc(4);
    size.writeUInt32BE(payload.length, 0);
    return Buffer.concat([header, size, payload]);
}

function parseFrame(buf) {
    if (!buf || buf.length < 8) return null;
    const messageType = (buf[1] >> 4) & 0x0f;
    const flags = buf[1] & 0x0f;
    // v3 完整服務端回應帶 4 位元組序號（flags bit0），其後才是 payload 長度
    const sizeOffset = (flags & 0x1) ? 8 : 4;
    if (buf.length < sizeOffset + 4) return null;
    const size = buf.readUInt32BE(sizeOffset);
    const payload = buf.slice(sizeOffset + 4, sizeOffset + 4 + size);
    return { messageType, flags, payload };
}

/**
 * 語音轉文字
 * @param {Buffer} audioBuffer  wav 檔案位元組（16k mono 16-bit，前端編碼）
 */
function recognize(pool, audioBuffer, opts = {}) {
    return new Promise(async (resolve, reject) => {
        let cfg;
        try {
            const row = await getAsrConfig(pool);
            if (!row) { const e = new Error('ASR 未設定（請至系統碼表管理填入 ASR_2_0 的 app_id / access_token）'); e.code = 'ASR_NOT_CONFIGURED'; return reject(e); }
            cfg = normalizeAsr(row);
        } catch (e) { return reject(e); }

        const ws = new WebSocket(ASR_WS_URL, {
            headers: {
                'X-Api-App-Key': cfg.appId,
                'X-Api-Access-Key': cfg.token,
                'X-Api-Resource-Id': cfg.resourceId,
                'X-Api-Connect-Id': randomUUID(),
            },
            handshakeTimeout: WS_TIMEOUT_MS,
        });
        const timer = setTimeout(() => { try { ws.terminate(); } catch (_) {} const e = new Error('ASR 逾時'); e.code = 'ASR_TIMEOUT'; reject(e); }, WS_TIMEOUT_MS);
        let settled = false;
        let finalText = '';

        ws.on('open', () => {
            const fullClient = {
                user: { uid: opts.uid || 'ermm' },
                audio: { format: 'wav', rate: cfg.sampleRate, bits: 16, channel: 1 },
                request: { model_name: 'bigmodel' },
            };
            ws.send(encodeFrame(0x1, 0x0, Buffer.from(JSON.stringify(fullClient)), 0x1));
            // 音訊單一包送完（最後一包 flags=0b0010）
            ws.send(encodeFrame(0x2, 0x2, audioBuffer, 0x0));
        });

        ws.on('message', (data) => {
            try {
                const frame = parseFrame(Buffer.isBuffer(data) ? data : Buffer.from(data));
                if (!frame) return;
                // messageType 9 = full server response；15 = error
                let json;
                try { json = JSON.parse(frame.payload.toString('utf8')); } catch (_) { return; }
                if (frame.messageType === 0xf || (typeof json.code === 'number' && json.code !== 0)) {
                    clearTimeout(timer);
                    if (!settled) {
                        settled = true;
                        try { ws.close(); } catch (_) {}
                        const e = new Error(`ASR 失敗 code=${json.code} ${json.message || ''}`);
                        e.code = 'ASR_API_ERROR';
                        reject(e);
                    }
                    return;
                }
                // v3 nostream 的 result 為物件；相容其他模式的陣列與 payload_msg 包裝
                const result = (json.payload_msg && json.payload_msg.result) || json.result;
                if (Array.isArray(result) && result[0] && typeof result[0].text === 'string') {
                    finalText = result[0].text;
                } else if (result && !Array.isArray(result) && typeof result.text === 'string') {
                    finalText = result.text;
                }
                // nostream 以幀 flags bit1 標記最後一包；其他模式可能使用 is_last_package
                if (json.is_last_package === true || (frame.flags & 0x2)) {
                    clearTimeout(timer);
                    if (!settled) { settled = true; try { ws.close(); } catch (_) {} resolve(finalText); }
                }
            } catch (e) { /* ignore parse errors, wait for final */ }
        });

        ws.on('error', (e) => {
            clearTimeout(timer);
            if (!settled) { settled = true; reject(e); }
        });
        ws.on('close', () => {
            clearTimeout(timer);
            if (!settled) { settled = true; resolve(finalText); }
        });
    });
}

/** 狀態：回報 LLM / TTS / ASR 是否就緒（直接查庫，不走快取） */
async function status(pool, getDefaultProvider) {
    const [ttsRow, asrRow] = await Promise.all([getTtsConfig(pool), getAsrConfig(pool)]);
    const provider = await getDefaultProvider(pool);
    return {
        llmReady: !!(provider && provider.api_key),
        provider: provider ? provider.provider : null,
        providerName: provider ? provider.provider_name : null,
        ttsReady: !!ttsRow,
        ttsVoice: ttsRow ? (ttsRow.value_alpha3 || null) : null,
        asrReady: !!asrRow,
        asrCluster: asrRow ? (asrRow.value_alpha3 || ASR_RESOURCE_ID_DEFAULT) : null,
    };
}

module.exports = { synthesize, recognize, status, getTtsConfig, getAsrConfig };
