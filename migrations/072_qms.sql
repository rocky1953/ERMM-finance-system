-- ============================================================================
-- 072 品质管理 QMS（OPS-05）
-- ----------------------------------------------------------------------------
-- 1) qms_inspection   IQC / IPQC / OQC 检验单与判定
-- 2) qms_defect       不良明细（柏拉图来源）
-- 3) qms_complaint    客诉单与闭环
-- 4) cams_module_permission 新增 qms
-- ============================================================================

CREATE TABLE IF NOT EXISTS qms_inspection (
    uid INT AUTO_INCREMENT PRIMARY KEY,
    bu_no VARCHAR(20) NOT NULL COMMENT '公司别',
    ref_type VARCHAR(10) NOT NULL DEFAULT 'IQC' COMMENT 'IQC/IPQC/OQC',
    ref_no VARCHAR(50) DEFAULT NULL COMMENT '来源单号（PO / MO / SO）',
    xitems VARCHAR(100) DEFAULT NULL COMMENT '料号 / 品项',
    supplier_name VARCHAR(200) DEFAULT NULL COMMENT '供应商（IQC）',
    client_name VARCHAR(200) DEFAULT NULL COMMENT '客户（OQC）',
    insp_date DATE NOT NULL COMMENT '检验日期',
    insp_qty DECIMAL(18,4) DEFAULT 0 COMMENT '检验数量',
    pass_qty DECIMAL(18,4) DEFAULT 0 COMMENT '合格数',
    fail_qty DECIMAL(18,4) DEFAULT 0 COMMENT '不合格数',
    result VARCHAR(10) DEFAULT 'PASS' COMMENT 'PASS/FAIL',
    inspector VARCHAR(50) DEFAULT NULL,
    remark VARCHAR(500) DEFAULT NULL,
    created_by VARCHAR(50) DEFAULT NULL,
    create_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_bu_date (bu_no, insp_date),
    INDEX idx_type (ref_type),
    INDEX idx_ref (ref_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='QMS 检验单（OPS-05）';

CREATE TABLE IF NOT EXISTS qms_defect (
    uid INT AUTO_INCREMENT PRIMARY KEY,
    inspection_id INT NOT NULL COMMENT '检验单 uid',
    defect_code VARCHAR(30) NOT NULL COMMENT '不良代码',
    defect_name VARCHAR(100) DEFAULT NULL COMMENT '不良名称',
    qty DECIMAL(18,4) DEFAULT 0 COMMENT '不良数量',
    severity VARCHAR(10) DEFAULT 'minor' COMMENT 'critical/major/minor',
    disposition VARCHAR(30) DEFAULT NULL COMMENT '处理方式 退货/特采/报废/返工',
    remark VARCHAR(500) DEFAULT NULL,
    INDEX idx_insp (inspection_id),
    INDEX idx_code (defect_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='QMS 不良明细（OPS-05）';

CREATE TABLE IF NOT EXISTS qms_complaint (
    uid INT AUTO_INCREMENT PRIMARY KEY,
    bu_no VARCHAR(20) NOT NULL COMMENT '公司别',
    client_name VARCHAR(200) DEFAULT NULL COMMENT '客户',
    xitems VARCHAR(100) DEFAULT NULL COMMENT '料号 / 品项',
    qty DECIMAL(18,4) DEFAULT 0 COMMENT '客诉数量',
    issue VARCHAR(500) NOT NULL COMMENT '客诉问题描述',
    severity VARCHAR(10) DEFAULT 'major' COMMENT 'critical/major/minor',
    status VARCHAR(20) DEFAULT 'open' COMMENT 'open/processing/closed',
    owner VARCHAR(50) DEFAULT NULL COMMENT '处理负责人',
    open_date DATE DEFAULT NULL COMMENT '受理日期',
    close_date DATE DEFAULT NULL COMMENT '结案日期',
    countermeasure VARCHAR(500) DEFAULT NULL COMMENT '改善对策',
    remark VARCHAR(500) DEFAULT NULL,
    created_by VARCHAR(50) DEFAULT NULL,
    create_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_bu_status (bu_no, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='QMS 客诉单（OPS-05）';

INSERT INTO cams_module_permission
    (module_code, module_name, module_group, allow_general, allow_operator, allow_admin, sort_order)
VALUES
    ('qms', '品质管理 QMS', '营运供应链', 1, 1, 1, 84)
ON DUPLICATE KEY UPDATE
    module_name=VALUES(module_name),
    module_group=VALUES(module_group),
    allow_operator=VALUES(allow_operator),
    allow_admin=VALUES(allow_admin),
    sort_order=VALUES(sort_order);

INSERT INTO schema_migrations (version, applied_at, description) VALUES
('072_qms', NOW(), 'OPS-05 品质管理：检验单+不良+客诉+权限')
ON DUPLICATE KEY UPDATE applied_at=NOW();
