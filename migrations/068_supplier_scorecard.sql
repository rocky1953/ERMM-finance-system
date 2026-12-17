-- ============================================================================
-- 068 供应商绩效评估（OPS-01）
-- ----------------------------------------------------------------------------
-- 1) sup_scorecard         供应商记分卡（按公司别 + 供应商 + 期间）
-- 2) sup_scorecard_detail  评分明细（关联采购单 PO，可下钻）
-- 3) cams_module_permission 新增 supplierScorecard
-- 数据来源：ermm_erp_po（交期 / 价格）、qms_inspection（IQC 品质，可选）
-- 评分：交期准时率 40% + 品质合格率 40% + 价格指数 20%
-- ============================================================================

CREATE TABLE IF NOT EXISTS sup_scorecard (
    uid INT AUTO_INCREMENT PRIMARY KEY,
    bu_no VARCHAR(20) NOT NULL COMMENT '公司别',
    vendor_name VARCHAR(200) NOT NULL COMMENT '供应商名称',
    period VARCHAR(10) NOT NULL COMMENT '期间 YYYY-MM',
    po_cnt INT DEFAULT 0 COMMENT '采购单笔数',
    on_time_cnt INT DEFAULT 0 COMMENT '准时交付笔数（deliver_ontime=Y）',
    on_time_rate DECIMAL(6,4) DEFAULT 0 COMMENT '交期准时率',
    quality_rate DECIMAL(6,4) DEFAULT 1 COMMENT '品质合格率（无检验数据默认 100%）',
    insp_cnt INT DEFAULT 0 COMMENT '关联检验单笔数',
    price_index DECIMAL(10,4) DEFAULT 100 COMMENT '价格指数（100=同料号均价，越低越优）',
    score DECIMAL(6,2) DEFAULT 0 COMMENT '综合评分 0-100',
    grade VARCHAR(2) DEFAULT 'C' COMMENT '分级 A/B/C/D',
    calc_time DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '重算时间',
    UNIQUE KEY uk_bu_vendor_period (bu_no, vendor_name, period),
    INDEX idx_period (period)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='供应商绩效记分卡（OPS-01）';

CREATE TABLE IF NOT EXISTS sup_scorecard_detail (
    uid INT AUTO_INCREMENT PRIMARY KEY,
    scorecard_id INT NOT NULL COMMENT '记分卡 uid',
    po_id VARCHAR(50) DEFAULT NULL COMMENT '采购单号',
    xitems VARCHAR(100) DEFAULT NULL COMMENT '料号 / 品项',
    po_date DATE DEFAULT NULL COMMENT '采购日期',
    po_qty DECIMAL(18,4) DEFAULT 0,
    unit_price DECIMAL(18,6) DEFAULT 0,
    po_amount DECIMAL(18,2) DEFAULT 0,
    on_time CHAR(1) DEFAULT 'N' COMMENT '是否准时 Y/N',
    insp_qty DECIMAL(18,4) DEFAULT 0 COMMENT 'IQC 检验数量',
    fail_qty DECIMAL(18,4) DEFAULT 0 COMMENT 'IQC 不良数量',
    price_ratio DECIMAL(10,4) DEFAULT 1 COMMENT '该单单价 / 同料号均价',
    INDEX idx_sc (scorecard_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='供应商记分卡明细（关联 PO，OPS-01）';

INSERT INTO cams_module_permission
    (module_code, module_name, module_group, allow_general, allow_operator, allow_admin, sort_order)
VALUES
    ('supplierScorecard', '供应商绩效评估', '营运供应链', 1, 1, 1, 80)
ON DUPLICATE KEY UPDATE
    module_name=VALUES(module_name),
    module_group=VALUES(module_group),
    allow_operator=VALUES(allow_operator),
    allow_admin=VALUES(allow_admin),
    sort_order=VALUES(sort_order);

INSERT INTO schema_migrations (version, applied_at, description) VALUES
('068_supplier_scorecard', NOW(), 'OPS-01 供应商绩效评估：记分卡+明细+权限')
ON DUPLICATE KEY UPDATE applied_at=NOW();
