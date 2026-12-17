/**
 * 导入财务仪表板资料（导出 / 模板 / 导入）
 * ------------------------------------------------------------------
 * 「财务仪表板」只读以下 4 张资料表，本模块把它们集中成一份 Excel：
 *   1. mgm_finance_summary   财务摘要（月度核心报表，唯一键 bu_no + YYYY_MM）
 *   2. mgm_invoice_details   发票明细（AR/AP，无唯一键，按 公司别+年月 覆盖导入）
 *   3. mgm_cash_safe_level   现金安全水位（主键 bu_no）
 *   4. industry_benchmark    同业标杆分位（唯一键 kpi_id + industry + year）
 *
 * 接口：
 *   GET  /api/dashboard-import/template          下载空白模板（含使用说明）
 *   GET  /api/dashboard-import/export            导出指定公司别/年月的现行资料
 *   POST /api/dashboard-import/import            导入（dry_run=true 只校验不写库）
 *
 * Excel 版式（与前端页面一致）：
 *   每个资料表工作表前 3 行为表头：第 1 行字段代码、第 2 行中文字段名、第 3 行填写规范，
 *   第 4 行起为资料行；导入时按字段代码（也兼容中文名）自动对栏，示例行 bu_no=SAMPLE 会被忽略。
 */
const express = require('express');
const ExcelJS = require('exceljs');
const router = express.Router();
const { pool } = require('../config/db');
const { ok, fail, fail500 } = require('../utils/response');
const audit = require('../services/audit');

// ===== 工作表名称 =====
const SHEET = {
    GUIDE: '使用说明',
    SUMMARY: '财务摘要',
    INVOICE: '发票明细',
    SAFE: '现金安全水位',
    BENCH: '同业标杆'
};

// ===== 字段定义： [字段代码, 中文名称, 类型(s文本/n数字/i整数/d日期), 必填] =====
const SUMMARY_FIELDS = [
    ['bu_no', '公司别（BU）', 's', 1],
    ['YYYY_MM', '年月（YYYY-MM）', 's', 1],
    ['YYYY', '年度（YYYY）', 's'],
    ['MM', '月份（MM）', 's'],
    ['flag', '数据标记／报表类型', 's'],
    // 流动资产
    ['cash_amt', '现金'],
    ['deposite_amt', '银行存款'],
    ['interest_amt', '应收利息'],
    ['AR_amt', '应收账款'],
    ['AR_bill_amt', '应收票据'],
    ['AR_debet_amt', '应收借项'],
    ['AR_temp_amt', '暂收款'],
    ['AR_affiliate_amt', '关系人应收'],
    ['AR_other_amt', '其他应收'],
    ['AR_dividend_amt', '应收股利'],
    // 存货
    ['stock_P_amt', '制成品存货'],
    ['stock_M_amt', '原料存货'],
    ['stock_S_amt', '副料存货'],
    ['stock_transit_amt', '在途存货'],
    ['stock_value_amt', '存货价值合计'],
    ['WIP_M_amt', '在制品-材料'],
    ['WIP_labor_amt', '在制品-人工'],
    ['WIP_EXP_amt', '在制品-费用'],
    ['reserve_loss_amt', '备抵损失（减项）'],
    // 预付
    ['prepay_EXP_amt', '预付设备'],
    ['prepay_goods_amt', '预付货款'],
    ['LQ_prepay_EQMT_amt', '流动预付设备'],
    // 非流动资产
    ['building_amt', '房屋及建筑'],
    ['acc_de_building', '房屋累计折旧'],
    ['equipment_amt', '机器设备'],
    ['acc_de_EQMT', '设备累计折旧'],
    ['vehicle_amt', '运输设备'],
    ['acc_de_vehicle', '车辆累计折旧'],
    ['office_amt', '办公设备'],
    ['acc_de_office', '办公累计折旧'],
    ['intangible_amt', '无形资产'],
    // 资产合计
    ['LQ_asset_amt', '流动资产合计'],
    ['FX_asset_amt', '非流动资产合计'],
    ['other_asset_amt', '其他资产'],
    ['ttl_asset_amt', '资产总额'],
    ['current_asset_amt', '流动资产小计'],
    ['non_current_asset_amt', '非流动资产小计'],
    // 流动负债
    ['loan_amt', '短期借款'],
    ['AP_amt', '应付账款'],
    ['AP_tax_amt', '应付税费'],
    ['AP_salary_amt', '应付薪资'],
    ['AP_other_amt', '其他应付'],
    ['deposit_liab_amt', '预收款项'],
    // 长期负债
    ['LT_loan_amt', '长期借款'],
    ['LT_debet_amt', '长期负债合计'],
    // 负债合计
    ['LQ_debet_amt', '流动负债合计'],
    ['debet_amt', '负债总额'],
    // 股东权益
    ['captial_stock', '股本'],
    ['captial_reserve', '资本公积'],
    ['legal_reserve', '法定盈余公积'],
    ['accumulated_amt', '累积盈余'],
    ['current_PL_amt', '本期损益'],
    ['stockholder_amt', '股东权益合计'],
    ['ttl_debet_amt', '负债及权益总额'],
    ['current_debet_amt', '流动负债小计'],
    ['long_term_debet_amt', '长期负债小计'],
    // 损益-收入
    ['sale_amt', '销货收入'],
    ['sale_cost_amt', '销货成本'],
    ['sale_discount_amt', '销货折扣'],
    ['net_sale_amt', '销货净额'],
    // 损益-费用
    ['sale_exp_amt', '销售费用'],
    ['MGM_EXP_amt', '管理费用'],
    ['finance_EXP_amt', '财务费用'],
    ['operation_EXP_amt', '营业费用合计'],
    // 损益-其他
    ['BIZ_other_INC_amt', '营业外收入'],
    ['others_INC_amt', '其他收入'],
    ['others_cost_amt', '其他支出'],
    ['INVEST_profit_amt', '投资收益'],
    ['AR_subsidy_amt', '补贴收入'],
    // 损益计算链
    ['BIZ_major_margin_amt', '营业毛利（销货收入-销货成本-增值税）'],
    ['BIZ_margin_amt', '营业利益'],
    ['operation_profit_amt', '营业利润'],
    ['pretax_profit_amt', '税前净利'],
    ['net_profit_amt', '净利'],
    ['sale_profit', '销货利润'],
    ['retained_income_amt', '保留盈余'],
    // 税务
    ['VAT_rate', '增值税率（填 13 表示 13%）'],
    ['VAT_amt', '增值税额'],
    ['free_tax_sale_amt', '免税销售'],
    ['on_tax_sale_amt', '应税销售'],
    ['on_tax_goods_amt', '应税货物'],
    ['on_tax_service_amt', '应税劳务'],
    ['po_tax_out_amt', '进项税额'],
    ['AP_tax_deduct_amt', '应付税抵扣'],
    ['addon_tax_amt', '附加税'],
    ['ttl_tax_simple_amt', '税额合计'],
    ['sale_tax_amt', '销项税额'],
    // 现金流量
    ['cash_begin_amt', '期初现金'],
    ['cash_operation_in', '营业活动现金流入'],
    ['cash_operation_out', '营业活动现金流出'],
    ['cash_invest_in', '投资活动现金流入'],
    ['cash_invest_out', '投资活动现金流出'],
    ['cash_finance_in', '筹资活动现金流入'],
    ['cash_finance_out', '筹资活动现金流出'],
    ['cash_end_amt', '期末现金'],
    // Z-Score 变量
    ['Z_X1', 'Z-X1（流动资产-流动负债）/总资产'],
    ['Z_X2', 'Z-X2 保留盈余/总资产'],
    ['Z_X3', 'Z-X3 营业利润/总资产'],
    ['Z_X4', 'Z-X4（股本+特别股）/总负债'],
    ['Z_X5', 'Z-X5 销货收入/总资产'],
    ['Z_score', 'Z-Score'],
    ['Z2_score', 'Z2-Score（私人公司）'],
    ['Z3_score', 'Z3-Score（非制造业）'],
    // BZ 破产概率
    ['BZ_X1', 'BZ-X1'],
    ['BZ_X2', 'BZ-X2'],
    ['BZ_X3', 'BZ-X3'],
    ['BZ_X4', 'BZ-X4'],
    ['BZ_X5', 'BZ-X5'],
    ['BZ_model', 'BZ 破产概率'],
    // JZ 营运能力
    ['JZ_ZA', 'JZ-ZA'],
    ['JZ_ZB', 'JZ-ZB'],
    ['JZ_ZC', 'JZ-ZC'],
    ['JZ_ZD', 'JZ-ZD'],
    ['JZ_model', 'JZ 营运能力'],
    ['wall_mode', 'Wolf 模型结果', 's'],
    ['risk_color', '风险灯号（RED/YELLOW/GREEN）', 's'],
    // 比率
    ['current_ratio', '流动比率'],
    ['quick_ratio', '速动比率'],
    ['debt_ratio', '负债比率'],
    ['ROI', '投资报酬率'],
    ['ROE', '股东权益报酬率'],
    ['ROA', '资产报酬率'],
    ['gross_margin', '毛利率'],
    ['net_margin', '净利率'],
    ['asset_turnover', '资产周转率'],
    ['inventory_turnover', '存货周转率'],
    ['receivable_turnover', '应收账款周转率'],
    ['IRR', '内部报酬率'],
    // 人事
    ['employee_cnt', '员工人数', 'i'],
    ['salary_amt', '薪资总额'],
    ['avg_salary', '平均薪资'],
    // 其他
    ['exchange_rate', '当前汇率'],
    ['batch_id', '最后更新批次', 's']
];

const INVOICE_FIELDS = [
    ['bu_no', '公司别（BU）', 's', 1],
    ['TX_type', '交易类型（AR=应收／AP=应付）', 's', 1],
    ['order_id', '订单编号（SO/PO）', 's'],
    ['client_id', '客户／供应商', 's'],
    ['invoice_no', '发票号码', 's'],
    ['sub_amt', '金额（未税）'],
    ['tax_type', '税别', 's'],
    ['tax_rate', '税率（填 5 表示 5%）'],
    ['VAT_amt', '税额'],
    ['wk_date', '发票日期（YYYY-MM-DD）', 'd'],
    ['pay_date', '付款日期（YYYY-MM-DD）', 'd'],
    ['payment', '已付款金额'],
    ['ageing_days', '账龄天数', 'i'],
    ['DB_CR', '借贷别（DR/CR）', 's'],
    ['YYYY_MM', '年月（YYYY-MM，留空则由发票日期推算）', 's'],
    ['remark', '备注', 's']
];

const SAFE_FIELDS = [
    ['bu_no', '公司别（BU）', 's', 1],
    ['safe_amount', '安全水位金额（元）', 'n', 1],
    ['set_by', '设定人账号', 's'],
    ['set_by_name', '设定人姓名', 's'],
    ['remark', '备注', 's']
];

const BENCH_FIELDS = [
    ['kpi_id', 'KPI 代码（对应 KPI 查询公式 id）', 's', 1],
    ['industry', '行业（制造业／批发零售业／全体）', 's', 1],
    ['year', '数据年度（如 2025）', 'i', 1],
    ['p10', '同业第 10 百分位'],
    ['p25', '同业第 25 百分位'],
    ['median', '同业中位数'],
    ['p75', '同业第 75 百分位'],
    ['p90', '同业第 90 百分位'],
    ['note', '备注／数据来源', 's']
];

const DEFS = [
    {
        key: 'summary', sheet: SHEET.SUMMARY, table: 'mgm_finance_summary', label: '财务摘要',
        fields: SUMMARY_FIELDS, keyCode: 'bu_no', keyFields: ['bu_no', 'YYYY_MM'],
        method: 'upsert', purpose: '月度资产负债表、损益表、现金流量与风险模型等全部核心指标',
        sample: { bu_no: 'SAMPLE', YYYY_MM: '2025-01', YYYY: '2025', MM: '01', cash_amt: 1200000, deposite_amt: 8600000, AR_amt: 5400000, stock_P_amt: 3200000, AP_amt: 2800000, sale_amt: 9800000, sale_cost_amt: 7200000, net_profit_amt: 860000 }
    },
    {
        key: 'invoice', sheet: SHEET.INVOICE, table: 'mgm_invoice_details', label: '发票明细',
        fields: INVOICE_FIELDS, keyCode: 'bu_no', keyFields: ['bu_no', 'YYYY_MM'],
        method: 'replace', purpose: '应收／应付发票明细，仪表板的应收应付账龄与客户结构分析来源',
        sample: { bu_no: 'SAMPLE', TX_type: 'AR', order_id: 'SO2501001', client_id: 'C0001', invoice_no: 'INV25010001', sub_amt: 100000, tax_rate: 13, VAT_amt: 13000, wk_date: '2025-01-15', YYYY_MM: '2025-01', DB_CR: 'DR' }
    },
    {
        key: 'safe', sheet: SHEET.SAFE, table: 'mgm_cash_safe_level', label: '现金安全水位',
        fields: SAFE_FIELDS, keyCode: 'bu_no', keyFields: ['bu_no'],
        method: 'upsert', purpose: '各公司别的现金安全水位，用于现金预测的低水位警示线',
        sample: { bu_no: 'SAMPLE', safe_amount: 3000000, remark: '示例：请删除或覆盖后再导入' }
    },
    {
        key: 'bench', sheet: SHEET.BENCH, table: 'industry_benchmark', label: '同业标杆',
        fields: BENCH_FIELDS, keyCode: 'kpi_id', keyFields: ['kpi_id', 'industry', 'year'],
        method: 'upsert', purpose: '各 KPI 的同业分位值（P10/P25/中位数/P75/P90），供仪表板同业对比',
        sample: { kpi_id: 'SAMPLE', industry: '制造业', year: 2025, p10: 0.9, p25: 1.1, median: 1.55, p75: 2.1, p90: 2.8, note: '示例：请删除或覆盖后再导入' }
    }
];

const MAX_ROWS_PER_SHEET = 5000;
const MAX_ERRORS_PER_SHEET = 50;
const BU_KEY_RE = /^[A-Za-z0-9][A-Za-z0-9_\-.#]{0,19}$/;
const KPI_KEY_RE = /^[A-Za-z0-9_]{1,50}$/;

// ===== 通用工具 =====
function normFields(list) {
    return list.map(f => ({ code: f[0], label: f[1], type: f[2] || 'n', req: !!f[3] }));
}
DEFS.forEach(d => { d.fields = normFields(d.fields); });

function pad2(v) { return String(v).padStart(2, '0'); }

function ymdStr(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** 取单元格的文字值（兼容公式、超连结、富文本、日期） */
function cellText(cell) {
    const v = cell && cell.value;
    if (v === null || v === undefined) return '';
    if (v instanceof Date) return ymdStr(v);
    if (typeof v === 'object') {
        if (Array.isArray(v.richText)) return v.richText.map(t => t.text).join('');
        if (v.result !== undefined && v.result !== null) return String(v.result);
        if (v.text !== undefined && v.text !== null) return String(v.text);
        if (v.error) return '';
        return '';
    }
    return String(v);
}

/** 数字解析：支持千分位、百分号（% 仅去掉符号，不除以 100） */
function toNumber(raw) {
    let s = String(raw).trim().replace(/,/g, '').replace(/\s/g, '');
    if (s === '') return { empty: true };
    if (/^-?\d+(\.\d+)?%$/.test(s)) s = s.slice(0, -1);
    const n = Number(s);
    if (!isFinite(n)) return { error: `「${raw}」不是有效数字` };
    return { value: n };
}

/** 日期解析：Date / YYYY-MM-DD / YYYY/MM/DD / YYYYMMDD */
function toDateStr(raw) {
    if (raw instanceof Date) return { value: ymdStr(raw) };
    const s = String(raw).trim();
    if (s === '') return { empty: true };
    const m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s) || /^(\d{4})(\d{2})(\d{2})$/.exec(s);
    if (m) return { value: `${m[1]}-${pad2(m[2])}-${pad2(m[3])}` };
    return { error: `「${raw}」不是有效日期（请用 YYYY-MM-DD）` };
}

/** 年月标准化：YYYY-MM / YYYY/MM / YYYY-MM-DD → YYYY-MM */
function toYYYYMM(raw) {
    const s = String(raw).trim().replace(/[./]/g, '-');
    if (s === '') return null;
    let m = /^(\d{4})-(\d{1,2})$/.exec(s);
    if (m) return `${m[1]}-${pad2(m[2])}`;
    m = /^(\d{4})-(\d{1,2})-\d{1,2}$/.exec(s);
    if (m) return `${m[1]}-${pad2(m[2])}`;
    m = /^(\d{4})(\d{2})$/.exec(s);
    if (m) return `${m[1]}-${m[2]}`;
    return null;
}

// ===== Excel 生成 =====
function styleGuideSheet(ws) {
    ws.columns = [{ width: 26 }, { width: 30 }, { width: 30 }, { width: 30 }, { width: 26 }];
}

function addGuideSheet(wb, meta) {
    const ws = wb.addWorksheet(SHEET.GUIDE);
    styleGuideSheet(ws);
    let r = 1;
    const title = (text) => {
        const cell = ws.getCell(r, 1);
        cell.value = text;
        cell.font = { bold: true, size: 15, color: { argb: 'FF1F4E79' } };
        ws.mergeCells(r, 1, r, 5);
        r += 1;
    };
    const sub = (text) => {
        const cell = ws.getCell(r, 1);
        cell.value = text;
        cell.font = { size: 10, color: { argb: 'FF808080' } };
        ws.mergeCells(r, 1, r, 5);
        r += 1;
    };
    const h = (text) => {
        r += 1;
        const cell = ws.getCell(r, 1);
        cell.value = text;
        cell.font = { bold: true, size: 12, color: { argb: 'FF1F4E79' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE6F1' } };
        ws.mergeCells(r, 1, r, 5);
        r += 1;
    };
    const p = (text) => {
        const cell = ws.getCell(r, 1);
        cell.value = text;
        cell.font = { size: 10 };
        cell.alignment = { vertical: 'middle', wrapText: true };
        ws.mergeCells(r, 1, r, 5);
        ws.getRow(r).height = 18;
        r += 1;
    };
    const tableRow = (cells, header) => {
        cells.forEach((v, i) => {
            const cell = ws.getCell(r, i + 1);
            cell.value = v;
            cell.font = header ? { bold: true, size: 10, color: { argb: 'FFFFFFFF' } } : { size: 10 };
            cell.alignment = { vertical: 'middle', wrapText: true };
            if (header) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
            cell.border = { top: { style: 'thin', color: { argb: 'FFCCCCCC' } }, left: { style: 'thin', color: { argb: 'FFCCCCCC' } }, bottom: { style: 'thin', color: { argb: 'FFCCCCCC' } }, right: { style: 'thin', color: { argb: 'FFCCCCCC' } } };
        });
        ws.getRow(r).height = header ? 20 : 28;
        r += 1;
    };

    title('导入财务仪表板资料 · Excel 模板');
    sub(`生成时间：${new Date().toLocaleString('zh-CN', { hour12: false })}　｜　资料表：${DEFS.length} 张　｜　${meta.note || ''}`);

    h('一、模块用途');
    p('本文件是「财务仪表板」的基础资料载体：模板用于批量录入，导出用于备份或编辑现行资料，导入用于把填好的资料一次性写入系统。');
    p('仪表板上的所有数字（资产负债、损益、现金水位、应收应付账龄、同业对比、风险灯号）都来自下面 4 张资料表。');

    h('二、使用步骤');
    p('1. 下载/打开本模板，切换到需要填写的资料表工作表。');
    p('2. 第 1～3 行是表头（字段代码 / 中文名称 / 填写规范），请勿删除或改动；第 4 行起逐行填写资料。');
    p('3. 模板中的示例行 bu_no 或 kpi_id 为 SAMPLE，导入时会被自动忽略，可保留也可删除。');
    p('4. 在「导入财务仪表板资料」页面选择文件，先点「校验」「校验」只检查不写库），确认无误后再点「开始导入」。');
    p('5. 需要修改现有资料时，建议先用「导出」把现行资料导出成同格式文件，改完再导入。');

    h('三、资料表清单');
    tableRow(['工作表', '资料表', '用途', '唯一键 / 导入方式'], true);
    DEFS.forEach(d => tableRow([
        d.sheet,
        d.table,
        d.purpose,
        d.method === 'replace'
            ? `${d.keyFields.join(' + ')}（覆盖式：先删除该 公司别+年月 的旧资料再写入）`
            : `${d.keyFields.join(' + ')}（存在则更新，不存在则新增）`
    ]));

    h('四、字段填写规范');
    p('· 必填：公司别 bu_no、年月 YYYY_MM（同业标杆为 kpi_id / industry / year），留空或格式错误会导致该行导入失败。');
    p('· 年月：一律使用 YYYY-MM，例如 2025-01；填 2025/01 或 202501 系统会自动转换。年度 YYYY 与月份 MM 由年月自动推导，无需填写。');
    p('· 数字：可直接填 1234567.89，也接受带千分位的 1,234,567.89；百分率请填数值本身（13 表示 13%）。');
    p('· 日期：一律使用 YYYY-MM-DD，例如 2025-01-31。');
    p('· 留空：表示「不提供该字段」——新增时套用数据库默认值，更新时保留系统现有值；若要把金额改为 0，请明确填写 0。');

    h('五、注意事项');
    p('· 发票明细为覆盖式导入：文件中出现的每个「公司别 + 年月」组合，会先删除系统中该组合的旧发票再加新资料，请务必导出核对后再导入。');
    p('· 财务摘要 / 现金安全水位 / 同业标杆 为更新式导入：按唯一键比对，命中则更新、未命中则新增，不会删除任何现有资料。');
    p('· 单张工作表单次最多导入 ' + MAX_ROWS_PER_SHEET + ' 行；超过请拆成多个文件分批导入。');
    p('· 导入结果会逐行回报错误原因（行号 + 说明），失败的资料行不会被写入，可修正后只补导失败的部分。');
    p('· 建议导入前先点「导出」留存一份现行资料，以便回溯。');
    return ws;
}

/** 写出一张资料表工作表（表头 + 资料行） */
function addDataSheet(wb, def, rows) {
    const ws = wb.addWorksheet(def.sheet, { views: [{ state: 'frozen', ySplit: 3 }] });
    ws.columns = def.fields.map(f => ({
        width: Math.max(12, Math.min(30, f.label.length * 2 + 6))
    }));

    def.fields.forEach((f, i) => {
        const c1 = ws.getCell(1, i + 1);
        c1.value = f.code;
        c1.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
        c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
        c1.alignment = { vertical: 'middle', horizontal: 'center' };

        const c2 = ws.getCell(2, i + 1);
        c2.value = f.label;
        c2.font = { bold: true, size: 10, color: { argb: 'FF1F4E79' } };
        c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE6F1' } };
        c2.alignment = { vertical: 'middle', wrapText: true };

        const c3 = ws.getCell(3, i + 1);
        c3.value = `${f.req ? '必填' : '选填'}·${{ s: '文本', n: '数字', i: '整数', d: '日期' }[f.type]}`;
        c3.font = { size: 9, italic: true, color: { argb: 'FF808080' } };
        c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
        c3.alignment = { vertical: 'middle', horizontal: 'center' };
    });
    ws.getRow(2).height = 30;
    ws.getRow(3).height = 16;

    let r = 4;
    (rows || []).forEach(obj => {
        def.fields.forEach((f, i) => {
            const cell = ws.getCell(r, i + 1);
            const val = obj[f.code];
            if (val === null || val === undefined || val === '') { cell.value = null; return; }
            if (f.type === 'n' || f.type === 'i') {
                const num = Number(val);
                if (isFinite(num)) {
                    cell.value = num;
                    cell.numFmt = f.type === 'i' ? '0' : '#,##0.00';
                } else {
                    cell.value = String(val);
                }
            } else if (f.type === 'd') {
                cell.value = val instanceof Date ? ymdStr(val) : String(val).substring(0, 10);
            } else {
                cell.value = String(val);
            }
            cell.font = { size: 10 };
        });
        r += 1;
    });
    return ws;
}

function buildWorkbook(rowsByKey, meta) {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'ERMM 财务模组';
    wb.created = new Date();
    addGuideSheet(wb, meta || {});
    DEFS.forEach(d => addDataSheet(wb, d, (rowsByKey && rowsByKey[d.key]) || []));
    return wb;
}

function sendWorkbook(res, wb, fileName) {
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
    return wb.xlsx.write(res).then(() => res.end());
}

function dateTag() {
    const d = new Date();
    return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

// ===== GET /template 下载模板 =====
router.get('/template', async (req, res) => {
    try {
        const rowsByKey = {};
        DEFS.forEach(d => { rowsByKey[d.key] = [d.sample]; });
        const wb = buildWorkbook(rowsByKey, { note: '空白模板（含示例行，导入时自动忽略）' });
        await sendWorkbook(res, wb, `财务仪表板资料_导入模板_${dateTag()}.xlsx`);
    } catch (err) { fail500(res, err); }
});

// ===== GET /export 导出 =====
router.get('/export', async (req, res) => {
    try {
        const buNo = (req.query.bu_no || '').trim();
        const yyyymm = toYYYYMM(req.query.YYYY_MM || '');
        const year = req.query.year ? Number(req.query.year) : null;

        const rowsByKey = {};

        // 1) 财务摘要
        let sql = 'SELECT * FROM mgm_finance_summary WHERE 1=1';
        const args = [];
        if (buNo) { sql += ' AND bu_no=?'; args.push(buNo); }
        if (yyyymm) { sql += ' AND YYYY_MM=?'; args.push(yyyymm); }
        sql += ' ORDER BY bu_no ASC, YYYY_MM ASC LIMIT 3000';
        const [summaryRows] = await pool.execute(sql, args);
        rowsByKey.summary = summaryRows;

        // 2) 发票明细
        let iSql = 'SELECT * FROM mgm_invoice_details WHERE 1=1';
        const iArgs = [];
        if (buNo) { iSql += ' AND bu_no=?'; iArgs.push(buNo); }
        if (yyyymm) { iSql += ' AND YYYY_MM=?'; iArgs.push(yyyymm); }
        iSql += ' ORDER BY bu_no ASC, YYYY_MM ASC, wk_date ASC LIMIT 5000';
        const [invoiceRows] = await pool.execute(iSql, iArgs);
        rowsByKey.invoice = invoiceRows;

        // 3) 现金安全水位
        const [safeRows] = buNo
            ? await pool.execute('SELECT * FROM mgm_cash_safe_level WHERE bu_no=?', [buNo])
            : await pool.execute('SELECT * FROM mgm_cash_safe_level ORDER BY bu_no ASC');
        rowsByKey.safe = safeRows;

        // 4) 同业标杆
        const [benchRows] = year
            ? await pool.execute('SELECT * FROM industry_benchmark WHERE year=? ORDER BY industry ASC, kpi_id ASC', [year])
            : await pool.execute('SELECT * FROM industry_benchmark ORDER BY year DESC, industry ASC, kpi_id ASC LIMIT 5000');
        rowsByKey.bench = benchRows;

        const scopeText = [buNo || '全部公司别', yyyymm || '全部期间', year ? `${year} 年度标杆` : '']
            .filter(Boolean).join(' · ');
        const wb = buildWorkbook(rowsByKey, { note: `导出范围：${scopeText}` });

        const nameParts = ['财务仪表板资料', buNo || '全部', yyyymm || '全部期间', dateTag()];
        await sendWorkbook(res, wb, `${nameParts.join('_')}.xlsx`);
    } catch (err) { fail500(res, err); }
});

// ===== POST /import 导入 =====
function fieldIndex(def) {
    const byCode = new Map();
    const byLabel = new Map();
    def.fields.forEach(f => {
        byCode.set(f.code.toLowerCase(), f);
        byLabel.set(f.label.replace(/\s/g, '').replace(/（.*?）/g, ''), f);
    });
    return { byCode, byLabel };
}

function matchField(def, indexes, raw) {
    const key = raw.replace(/\s/g, '');
    if (!key) return null;
    return indexes.byCode.get(key.toLowerCase()) || indexes.byLabel.get(key.replace(/（.*?）/g, '')) || null;
}

/** 解析单张资料表工作表 */
function parseSheet(ws, def) {
    const indexes = fieldIndex(def);
    const colField = {};        // 列号 -> 字段定义
    const mapped = new Set();

    ws.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
        const f = matchField(def, indexes, cellText(cell).trim());
        if (f && !mapped.has(f.code)) { colField[col] = f; mapped.add(f.code); }
    });

    const out = {
        rows: [], errors: [], total: 0,
        mappedCodes: def.fields.filter(f => mapped.has(f.code)).map(f => f.code)
    };
    if (!mapped.size) {
        out.errors.push({ row: 1, message: '表头未识别到任何有效字段代码，请确认工作表版式是否正确' });
        return out;
    }

    // 判断表头占几行：第 1 行字段代码；若第 2、3 行不是有效键值，视为中文名／填写说明行
    const keyRe = def.keyCode === 'kpi_id' ? KPI_KEY_RE : BU_KEY_RE;
    const keyCol = Object.keys(colField).find(c => colField[c].code === def.keyCode);
    let headerRows = 1;
    if (keyCol) {
        const t2 = cellText(ws.getRow(2).getCell(Number(keyCol))).trim();
        const t3 = cellText(ws.getRow(3).getCell(Number(keyCol))).trim();
        if (t2 && !keyRe.test(t2) && !/^sample$/i.test(t2)) headerRows = 2;
        if (headerRows === 2 && t3 && !keyRe.test(t3) && !/^sample$/i.test(t3)) headerRows = 3;
    }

    for (let r = headerRows + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const values = {};
        let filled = 0;
        let rowError = null;

        Object.keys(colField).forEach(colKey => {
            if (rowError) return;
            const f = colField[colKey];
            const rawCell = cellText(row.getCell(Number(colKey)));
            if (rawCell === '') return;
            filled += 1;
            if (f.type === 'n' || f.type === 'i') {
                const num = toNumber(rawCell);
                if (num.error) { rowError = `字段 ${f.code}（${f.label}）${num.error}`; return; }
                if (num.empty) return;
                values[f.code] = f.type === 'i' ? Math.round(num.value) : num.value;
            } else if (f.type === 'd') {
                const dt = toDateStr(rawCell);
                if (dt.error) { rowError = `字段 ${f.code}（${f.label}）${dt.error}`; return; }
                if (dt.empty) return;
                values[f.code] = dt.value;
            } else {
                values[f.code] = String(rawCell).trim();
            }
        });

        if (!filled) continue;               // 完全空白行直接跳过

        if (rowError) { out.total += 1; out.errors.push({ row: r, message: rowError }); continue; }

        // 示例行过滤（不计入资料行数）
        const keyVal = String(values[def.keyCode] == null ? '' : values[def.keyCode]).trim();
        if (/^sample$/i.test(keyVal) || keyVal === '示例') continue;

        out.total += 1;
        if (!keyVal) {
            out.errors.push({ row: r, message: `缺少必填字段 ${def.keyCode}` });
            continue;
        }
        if (!keyRe.test(keyVal)) {
            out.errors.push({ row: r, message: `字段 ${def.keyCode} 的值「${keyVal}」格式不正确` });
            continue;
        }

        // 必填检查
        const missReq = def.fields.filter(f => f.req && (values[f.code] === undefined || values[f.code] === ''));
        if (missReq.length) {
            out.errors.push({ row: r, message: `缺少必填字段：${missReq.map(f => f.code).join('、')}` });
            continue;
        }

        out.rows.push({ row: r, values });
    }
    return out;
}

/** 依资料表特性补算衍生字段 */
function normalizeRow(def, values) {
    if (def.key === 'summary') {
        values.YYYY_MM = toYYYYMM(values.YYYY_MM) || values.YYYY_MM;
        if (!/^\d{4}-\d{2}$/.test(values.YYYY_MM)) {
            return `年月「${values.YYYY_MM}」格式不正确，请使用 YYYY-MM`;
        }
        // 年度 / 月份一律由年月推导，避免两者不一致造成汇总口径错误
        values.YYYY = values.YYYY_MM.substring(0, 4);
        values.MM = values.YYYY_MM.substring(5, 7);
    }
    if (def.key === 'invoice') {
        if (values.YYYY_MM) {
            const v = toYYYYMM(values.YYYY_MM);
            if (!v) return `年月「${values.YYYY_MM}」格式不正确，请使用 YYYY-MM`;
            values.YYYY_MM = v;
        } else if (values.wk_date) {
            values.YYYY_MM = values.wk_date.substring(0, 7);
        } else {
            return '年月 YYYY_MM 与发票日期 wk_date 不可同时为空';
        }
    }
    return null;
}

function buildUpsertSql(table, values, keyFields) {
    const cols = Object.keys(values);
    const idents = cols.map(c => `\`${c}\``).join(', ');
    const holders = cols.map(() => '?').join(', ');
    const updates = cols.filter(c => keyFields.indexOf(c) === -1).map(c => `\`${c}\`=VALUES(\`${c}\`)`);
    if (!updates.length) {
        return { sql: `INSERT IGNORE INTO ${table} (${idents}) VALUES (${holders})`, args: cols.map(c => values[c]) };
    }
    return {
        sql: `INSERT INTO ${table} (${idents}) VALUES (${holders}) ON DUPLICATE KEY UPDATE ${updates.join(', ')}`,
        args: cols.map(c => values[c])
    };
}

async function writeSummary(conn, def, rows, reqUser) {
    let okCount = 0;
    const errors = [];
    for (const item of rows) {
        const v = item.values;
        const { sql, args } = buildUpsertSql(def.table, v, def.keyFields);
        try { await conn.execute(sql, args); okCount += 1; }
        catch (e) { errors.push({ row: item.row, message: e.message }); }
    }
    return { success: okCount, errors, replaced: 0 };
}

async function writeSafe(conn, def, rows, reqUser) {
    let okCount = 0;
    const errors = [];
    for (const item of rows) {
        const v = item.values;
        if (!v.set_by && reqUser) v.set_by = reqUser.user_id || null;
        if (!v.set_by_name && reqUser) v.set_by_name = reqUser.xuser_name || '';
        const cols = Object.keys(v);
        const idents = cols.map(c => `\`${c}\``).join(', ');
        const holders = cols.map(() => '?').join(', ');
        const updates = cols.filter(c => c !== 'bu_no').map(c => `\`${c}\`=VALUES(\`${c}\`)`);
        updates.push('`set_time`=NOW()');
        const sql = updates.length
            ? `INSERT INTO ${def.table} (${idents}) VALUES (${holders}) ON DUPLICATE KEY UPDATE ${updates.join(', ')}`
            : `INSERT INTO ${def.table} (${idents}) VALUES (${holders}) ON DUPLICATE KEY UPDATE \`set_time\`=NOW()`;
        try { await conn.execute(sql, cols.map(c => v[c])); okCount += 1; }
        catch (e) { errors.push({ row: item.row, message: e.message }); }
    }
    return { success: okCount, errors, replaced: 0 };
}

async function writeBench(conn, def, rows) {
    let okCount = 0;
    const errors = [];
    for (const item of rows) {
        const { sql, args } = buildUpsertSql(def.table, item.values, def.keyFields);
        try { await conn.execute(sql, args); okCount += 1; }
        catch (e) { errors.push({ row: item.row, message: e.message }); }
    }
    return { success: okCount, errors, replaced: 0 };
}

/** 发票明细：按 公司别 + 年月 覆盖（先删后插） */
async function writeInvoice(conn, def, rows) {
    const errors = [];
    if (!rows.length) return { success: 0, errors, replaced: 0 };

    const scopes = [...new Set(rows.map(r => `${r.values.bu_no}||${r.values.YYYY_MM}`))];
    for (const s of scopes) {
        const [bu, ym] = s.split('||');
        try { await conn.execute('DELETE FROM mgm_invoice_details WHERE bu_no=? AND YYYY_MM=?', [bu, ym]); }
        catch (e) { return { success: 0, errors: [{ row: '-', message: `清理旧资料失败：${e.message}` }], replaced: 0 }; }
    }

    const colSet = new Set();
    rows.forEach(r => Object.keys(r.values).forEach(c => colSet.add(c)));
    const cols = def.fields.filter(f => colSet.has(f.code)).map(f => f.code);
    const idents = cols.map(c => `\`${c}\``).join(', ');
    const holders = `(${cols.map(() => '?').join(', ')})`;

    let okCount = 0;
    const CHUNK = 100;
    for (let i = 0; i < rows.length; i += CHUNK) {
        const slice = rows.slice(i, i + CHUNK);
        const args = [];
        slice.forEach(r => cols.forEach(c => args.push(r.values[c] === undefined ? null : r.values[c])));
        const sql = `INSERT INTO ${def.table} (${idents}) VALUES ${slice.map(() => holders).join(', ')}`;
        try { await conn.execute(sql, args); okCount += slice.length; }
        catch (e) {
            // 整批失败时逐行重试，定位具体错误行
            for (const r of slice) {
                const one = `INSERT INTO ${def.table} (${idents}) VALUES ${holders}`;
                try { await conn.execute(one, cols.map(c => r.values[c] === undefined ? null : r.values[c])); okCount += 1; }
                catch (e2) { errors.push({ row: r.row, message: e2.message }); }
            }
        }
    }
    return { success: okCount, errors, replaced: scopes.length };
}

router.post('/import', async (req, res) => {
    const body = req.body || {};
    const b64 = body.file_base64 || body.fileBase64;
    const fileName = body.file_name || body.fileName || 'upload.xlsx';
    const dryRun = body.dry_run === true || body.dryRun === true;
    if (!b64) return fail(res, '请先选择要导入的 Excel 文件');

    const wb = new ExcelJS.Workbook();
    try {
        const buf = Buffer.from(String(b64).replace(/^data:[^;]+;base64,/, ''), 'base64');
        if (!buf.length) return fail(res, '文件内容为空，请重新选择');
        await wb.xlsx.load(buf);
    } catch (e) {
        return fail(res, `无法解析 Excel 文件：${e.message}`);
    }

    const started = Date.now();
    const sheetResults = [];
    let conn = null;

    try {
        if (!dryRun) {
            conn = await pool.getConnection();
            await conn.beginTransaction();
        }

        for (const def of DEFS) {
            const ws = wb.getWorksheet(def.sheet) ||
                wb.worksheets.find(w => (w.name || '').replace(/\s/g, '') === def.sheet);
            if (!ws) {
                sheetResults.push({
                    sheet: def.sheet, table: def.table, label: def.label, method: def.method,
                    missing: true, total: 0, success: 0, failed: 0, replaced: 0, errors: [],
                    message: `模板中未找到「${def.sheet}」工作表，已跳过`
                });
                continue;
            }

            const parsed = parseSheet(ws, def);
            const errors = parsed.errors.slice();

            let written = { success: 0, errors: [], replaced: 0 };
            if (parsed.total > MAX_ROWS_PER_SHEET) {
                errors.push({ row: '-', message: `单表资料 ${parsed.total} 行，超过单次上限 ${MAX_ROWS_PER_SHEET} 行` });
            } else {
                // 逐行补算衍生字段
                const validRows = [];
                for (const item of parsed.rows) {
                    const msg = normalizeRow(def, item.values);
                    if (msg) errors.push({ row: item.row, message: msg });
                    else validRows.push(item);
                }
                if (!dryRun && validRows.length) {
                    if (def.key === 'summary') written = await writeSummary(conn, def, validRows, req.user);
                    else if (def.key === 'invoice') written = await writeInvoice(conn, def, validRows);
                    else if (def.key === 'safe') written = await writeSafe(conn, def, validRows, req.user);
                    else written = await writeBench(conn, def, validRows);
                } else {
                    written.success = validRows.length;
                    if (def.key === 'invoice') {
                        written.replaced = new Set(validRows.map(r => `${r.values.bu_no}||${r.values.YYYY_MM}`)).size;
                    }
                }
            }

            const allErrors = errors.concat(written.errors || []);
            sheetResults.push({
                sheet: def.sheet, table: def.table, label: def.label, method: def.method,
                missing: false,
                total: parsed.total,
                success: written.success,
                failed: allErrors.length,
                replaced: written.replaced || 0,
                error_total: allErrors.length,
                errors: allErrors.slice(0, MAX_ERRORS_PER_SHEET),
                errors_truncated: allErrors.length > MAX_ERRORS_PER_SHEET
            });
        }

        if (conn) await conn.commit();
    } catch (e) {
        if (conn) { try { await conn.rollback(); } catch (e2) { /* ignore */ } }
        return fail500(res, e);
    } finally {
        if (conn) conn.release();
    }

    const totals = sheetResults.reduce((acc, s) => {
        acc.success += s.success;
        acc.failed += s.failed;
        acc.replaced += s.replaced || 0;
        return acc;
    }, { success: 0, failed: 0, replaced: 0 });

    if (!dryRun) {
        audit.log(req, {
            module: 'dashboardImport', action: 'IMPORT', businessType: 'DASHBOARD-EXCEL',
            businessId: fileName,
            summary: `导入财务仪表板资料 ${fileName}：成功 ${totals.success} 行，失败 ${totals.failed} 行`,
            after: { file: fileName, totals, sheets: sheetResults.map(s => ({ sheet: s.sheet, success: s.success, failed: s.failed })) }
        });
    }

    ok(res, {
        file_name: fileName,
        dry_run: dryRun,
        elapsed_ms: Date.now() - started,
        sheets: sheetResults,
        totals
    }, dryRun ? '校验完成（未写入数据库）' : '导入完成');
});

module.exports = router;
module.exports.DEFS = DEFS;
module.exports.SHEET = SHEET;
module.exports.buildWorkbook = buildWorkbook;
module.exports.toYYYYMM = toYYYYMM;
