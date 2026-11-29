-- ============================================================================
-- 062 系統碼表新增第 4 個文字欄位 value_alpha4
-- ----------------------------------------------------------------------------
-- 背景：碼表管理畫面在 字串1~3 之後再增加「字串4」，供 TTS 等模組存放第 4 個參數。
-- 口徑：varchar(200)，可為 NULL，不影響既有欄位。
-- ============================================================================

SET @has = (SELECT COUNT(*) FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='cams_system_codes' AND COLUMN_NAME='value_alpha4');
SET @ddl = IF(@has=0, 'ALTER TABLE `cams_system_codes` ADD COLUMN `value_alpha4` varchar(200) DEFAULT NULL COMMENT ''字串4'' AFTER `value_alpha3`', 'SELECT 1');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

INSERT INTO schema_migrations (version, applied_at, description) VALUES
('062_system_codes_alpha4', NOW(), '系統碼表新增文字欄位 value_alpha4')
ON DUPLICATE KEY UPDATE applied_at=NOW();

SELECT COLUMN_NAME, COLUMN_TYPE FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='cams_system_codes' AND COLUMN_NAME='value_alpha4';
