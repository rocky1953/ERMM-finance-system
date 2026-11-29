-- ============================================================================
-- 061 系統碼表新增文字欄位 value_alpha1 / value_alpha2 / value_alpha3
-- ----------------------------------------------------------------------------
-- 背景：碼表管理畫面需要三個文字欄位（例如 TTS 的 app_id / voice_id / 音色名稱），
--       舊版 DB 部分環境只有 value_alpha1 / value_alpha2，且前端與 API 未開放編輯。
-- 口徑：三個欄位皆為 varchar(200)，可為 NULL，不影響既有 DECIMAL 數值欄位。
-- ============================================================================

-- 冪等加列（MySQL 8 不支援 ADD COLUMN IF NOT EXISTS，使用動態 DDL）
SET @has = (SELECT COUNT(*) FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='cams_system_codes' AND COLUMN_NAME='value_alpha1');
SET @ddl = IF(@has=0, 'ALTER TABLE `cams_system_codes` ADD COLUMN `value_alpha1` varchar(200) DEFAULT NULL COMMENT ''字串1(授權碼)'' AFTER `value_number3`', 'SELECT 1');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

SET @has = (SELECT COUNT(*) FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='cams_system_codes' AND COLUMN_NAME='value_alpha2');
SET @ddl = IF(@has=0, 'ALTER TABLE `cams_system_codes` ADD COLUMN `value_alpha2` varchar(200) DEFAULT NULL COMMENT ''字串2'' AFTER `value_alpha1`', 'SELECT 1');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

SET @has = (SELECT COUNT(*) FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='cams_system_codes' AND COLUMN_NAME='value_alpha3');
SET @ddl = IF(@has=0, 'ALTER TABLE `cams_system_codes` ADD COLUMN `value_alpha3` varchar(200) DEFAULT NULL COMMENT ''字串3'' AFTER `value_alpha2`', 'SELECT 1');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

INSERT INTO schema_migrations (version, applied_at, description) VALUES
('061_system_codes_alpha3', NOW(), '系統碼表新增文字欄位 value_alpha1~3')
ON DUPLICATE KEY UPDATE applied_at=NOW();

SELECT COLUMN_NAME, COLUMN_TYPE FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='cams_system_codes'
  AND COLUMN_NAME IN ('value_alpha1','value_alpha2','value_alpha3');
