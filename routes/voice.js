/**
 * AI 語音助手路由 —— 純自由對話（不帶財務 RAG 上下文）
 *   GET  /api/voice/status        就緒狀態（LLM / TTS / ASR）
 *   POST /api/voice/chat          與系統預設 LLM 對話（多輪 messages）
 *   POST /api/voice/asr           音訊(base64 wav) → 文字
 *   POST /api/voice/tts           文字 → 音訊(base64 mp3)
 *   POST /api/voice/test          語音自檢（用設定好的金鑰合成一句測試音）
 *
 * LLM 一律取「LLM 服務商管理」中的預設值（is_default=1 且有 api_key）。
 */
const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');
const { ok, fail, fail500 } = require('../utils/response');
const { chatCompletion, getDefaultProvider } = require('../utils/llmClient');
const voice = require('../services/voiceService');
let auditCall = () => Promise.resolve();
try { ({ auditCall } = require('../services/llmAudit')); } catch (_) { /* 模組不存在時 fail-open */ }

const MAX_HISTORY = 20;
const SYSTEM_PROMPTS = {
    'zh-CN': '你是 ERMM 系統的 AI 助手。請用簡潔、友善的語氣回答使用者的問題；若被問及財務數據，請說明你目前不即時連接資料庫，建議改用「AI 問答」模組。',
    'zh-TW': '你是 ERMM 系統的 AI 助手。請用簡潔、友善的語氣回答使用者的問題；若被問及財務數據，請說明你目前不即時連接資料庫，建議改用「AI 問答」模組。',
    'en': 'You are the AI assistant of the ERMM system. Answer concisely and politely. If asked about financial figures, explain that you are not connected to the database in real time and suggest using the "AI Q&A" module instead.',
};
function langOf(req) {
    const s = String(req.body?.lang || req.query?.lang || '').toLowerCase();
    if (s.startsWith('en')) return 'en';
    if (s.includes('cn') || s.includes('sg')) return 'zh-CN';
    return 'zh-TW';
}

// GET /status
router.get('/status', async (req, res) => {
    try {
        const st = await voice.status(pool, getDefaultProvider);
        ok(res, st);
    } catch (err) { fail500(res, err); }
});

// POST /chat  { messages:[{role,content}], lang }
router.post('/chat', async (req, res) => {
    try {
        const messages = Array.isArray(req.body?.messages) ? req.body.messages : null;
        if (!messages || messages.length === 0) return fail(res, 'messages 必填，且需為非空陣列');
        // 過濾 & 截斷
        const clean = messages
            .filter(m => m && (m.role === 'user' || m.role === 'assistant' || m.role === 'system') && typeof m.content === 'string')
            .map(m => ({ role: m.role, content: String(m.content).slice(0, 4000) }))
            .slice(-MAX_HISTORY);
        if (clean.length === 0) return fail(res, 'messages 內容無效');

        const provider = await getDefaultProvider(pool);
        if (!provider || !provider.api_key) {
            return fail(res, '尚未設定預設 LLM 服務商，請至「系統設定 → LLM 服務商管理」新增並設為預設');
        }
        const lang = langOf(req);
        // 若前端未提供 system，補一個輕量預設
        const hasSystem = clean.some(m => m.role === 'system');
        const finalMessages = hasSystem ? clean : [{ role: 'system', content: SYSTEM_PROMPTS[lang] }, ...clean];

        const t0 = Date.now();
        const meta = await chatCompletion(
            { base_url: provider.base_url, api_key: provider.api_key, model: provider.model },
            finalMessages,
            { temperature: 0.7, max_tokens: 2048, timeout: 90000, returnMeta: true }
        );
        const answer = meta.content;
        auditCall({
            bu_no: (req.user && req.user.bu_no) || null,
            xuser_id: req.user?.user_id || 'unknown',
            xuser_name: req.user?.xuser_name || '',
            conversation_id: req.body?.conversation_id || null,
            provider: provider.provider,
            model: provider.model,
            endpoint: 'voiceChat',
            system_prompt: SYSTEM_PROMPTS[lang],
            user_prompt: clean.filter(m => m.role === 'user').slice(-1)[0]?.content || '',
            assistant_reply: answer,
            prompt_tokens: meta.prompt_tokens, completion_tokens: meta.completion_tokens, total_tokens: meta.total_tokens,
            latency_ms: meta.latency_ms || (Date.now() - t0),
            status: 'SUCCESS', error_msg: null, ip_address: req.ip || null,
        }).catch(() => {});

        ok(res, { answer, provider: provider.provider_name, model: provider.model, usage: { total_tokens: meta.total_tokens } });
    } catch (err) { fail500(res, err); }
});

// POST /asr  { audio_base64 }
router.post('/asr', async (req, res) => {
    try {
        const b64 = String(req.body?.audio_base64 || '').trim();
        if (!b64) return fail(res, 'audio_base64 必填');
        // 容錯：去掉 data URI 前綴
        const pure = b64.replace(/^data:audio\/[a-z0-9+.-]+;base64,/, '');
        const buf = Buffer.from(pure, 'base64');
        if (buf.length < 64) return fail(res, '音訊資料過短');
        const text = await voice.recognize(pool, buf, { uid: req.user?.user_id || 'ermm' });
        ok(res, { text: text || '' });
    } catch (err) {
        if (err.code === 'ASR_NOT_CONFIGURED') return fail(res, err.message);
        fail500(res, err);
    }
});

// POST /tts  { text, voice?, speed? }
router.post('/tts', async (req, res) => {
    try {
        const text = String(req.body?.text || '').trim();
        if (!text) return fail(res, 'text 必填');
        const result = await voice.synthesize(pool, text.slice(0, 2000), {
            voice: req.body?.voice, speed: req.body?.speed, uid: req.user?.user_id || 'ermm',
        });
        ok(res, { audio_base64: result.buffer.toString('base64'), format: result.format, voice: result.voice });
    } catch (err) {
        if (err.code === 'TTS_API_ERROR' || err.code === 'TTS_EMPTY' || err.code === 'TTS_NOT_CONFIGURED') return fail(res, err.message);
        fail500(res, err);
    }
});

// POST /test —— 用設定好的金鑰合成「你好，我是 ERMM 語音助手」驗證 TTS 通路
router.post('/test', async (req, res) => {
    try {
        const st = await voice.status(pool, getDefaultProvider);
        let ttsOk = null, ttsErr = null;
        if (st.ttsReady) {
            try {
                const r = await voice.synthesize(pool, '你好，我是 ERMM 語音助手。');
                ttsOk = r.buffer.length > 1000;
            } catch (e) { ttsErr = e.message; }
        }
        ok(res, { status: st, ttsOk, ttsErr });
    } catch (err) { fail500(res, err); }
});

module.exports = router;
