-- ============================================================================
-- 063 AI 語音助手模組：權限放行 + TTS/ASR 碼表佔位行
-- ----------------------------------------------------------------------------
-- 1) cams_module_permission 新增 voiceChat，三角色全放行（側邊欄才會出現）。
-- 2) cams_system_codes 新增 TTS_2_0 / ASR_2_0 兩個碼表類型的佔位碼值，
--    金鑰欄位留空，由使用者在「系統設定 → 系統碼表管理」填入真實 app_id / access_token。
--    欄位約定：
--      TTS_2_0 : alpha1=app_id, alpha2=access_token, alpha3=voice(音色ID),
--                alpha4=cluster(預設 volcano_tts), number1=sample_rate(預設 24000)
--      ASR_2_0 : alpha1=app_id, alpha2=access_token, alpha3=cluster,
--                number1=sample_rate(預設 16000)
-- ============================================================================

-- 1. 模組權限（三角色放行）
INSERT INTO cams_module_permission (module_code, module_name, module_group, allow_general, allow_operator, allow_admin, sort_order)
VALUES ('voiceChat', 'AI 语音助手', '经营决策', 1, 1, 1, 10)
ON DUPLICATE KEY UPDATE allow_general=1, allow_operator=1, allow_admin=1;

-- 2. TTS / ASR 碼表佔位行（金鑰留空）
INSERT INTO cams_system_codes
    (code_type, code_value, value_description, value_number1, value_alpha1, value_alpha2, value_alpha3, value_alpha4, sort_order, inuse_flag)
VALUES
    ('TTS_2_0', 'default', '豆包TTS 2.0：alpha1=app_id, alpha2=access_token, alpha3=voice, alpha4=cluster(預設volcano_tts), number1=sample_rate(預設24000)',
     24000, NULL, NULL, NULL, 'volcano_tts', 0, 'USE'),
    ('ASR_2_0', 'default', '豆包ASR 2.0：alpha1=app_id, alpha2=access_token, alpha3=cluster, number1=sample_rate(預設16000)',
     16000, NULL, NULL, NULL, NULL, 0, 'USE')
ON DUPLICATE KEY UPDATE value_description=VALUES(value_description);

INSERT INTO schema_migrations (version, applied_at, description) VALUES
('063_voice_chat_module', NOW(), 'AI 語音助手模組：voiceChat 權限 + TTS/ASR 碼表佔位')
ON DUPLICATE KEY UPDATE applied_at=NOW();

SELECT module_code, allow_general, allow_operator, allow_admin FROM cams_module_permission WHERE module_code='voiceChat';
SELECT code_type, code_value, value_alpha1 IS NULL AS no_key FROM cams_system_codes WHERE code_type IN ('TTS_2_0','ASR_2_0');
