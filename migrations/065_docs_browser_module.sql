-- ============================================================================
-- 065 文档浏览模块权限
-- docsBrowser 与系统文件其他文档一致，仅管理员可见及读取。
-- ============================================================================

INSERT INTO cams_module_permission
    (module_code, module_name, module_group, allow_general, allow_operator, allow_admin, sort_order)
VALUES
    ('docsBrowser', '文档浏览', '系统文件', 0, 0, 1, 66)
ON DUPLICATE KEY UPDATE
    module_name=VALUES(module_name),
    module_group=VALUES(module_group),
    allow_general=VALUES(allow_general),
    allow_operator=VALUES(allow_operator),
    allow_admin=VALUES(allow_admin),
    sort_order=VALUES(sort_order);

INSERT INTO schema_migrations (version, applied_at, description) VALUES
('065_docs_browser_module', NOW(), '文档浏览模块：docsBrowser 权限')
ON DUPLICATE KEY UPDATE applied_at=NOW();

SELECT module_code, module_name, module_group, allow_general, allow_operator, allow_admin
FROM cams_module_permission WHERE module_code='docsBrowser';
