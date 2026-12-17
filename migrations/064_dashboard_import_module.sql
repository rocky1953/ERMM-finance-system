-- ============================================================================
-- 064 导入财务仪表板资料模块：权限放行
-- ----------------------------------------------------------------------------
-- 1) cams_module_permission 新增 dashboardImport（一般 0 / 操作员 1 / 管理员 1），
--    对应 index.html 的 data-page="dashboardImport" 与左侧「仪表板」分组。
-- 2) 本模块会写入 mgm_finance_summary / mgm_invoice_details /
--    mgm_cash_safe_level / industry_benchmark 四张资料表，
--    因此不开放给「一般」角色，避免误操作覆盖仪表板来源数据。
-- ============================================================================

INSERT INTO cams_module_permission
    (module_code, module_name, module_group, allow_general, allow_operator, allow_admin, sort_order)
VALUES
    ('dashboardImport', '导入财务仪表板资料', '仪表板', 0, 1, 1, 70)
ON DUPLICATE KEY UPDATE
    module_name=VALUES(module_name),
    module_group=VALUES(module_group),
    allow_operator=VALUES(allow_operator),
    allow_admin=VALUES(allow_admin),
    sort_order=VALUES(sort_order);

INSERT INTO schema_migrations (version, applied_at, description) VALUES
('064_dashboard_import_module', NOW(), '导入财务仪表板资料模块：dashboardImport 权限')
ON DUPLICATE KEY UPDATE applied_at=NOW();

SELECT module_code, module_name, module_group, allow_general, allow_operator, allow_admin
FROM cams_module_permission WHERE module_code='dashboardImport';
