/* 模组功能与操作说明（Module Guide）数据
 * 覆盖所有侧边栏模块，供 app.js 的 ModuleGuide 使用。
 * 结构：{ 模块ID: { zh: {功能,操作,输出}, en: {Purpose,Operation,Output} } }
 */
window.MODULE_GUIDES = {
    dashboard: {
        zh: { 功能: '财务营运一页总览：企业概况卡、KPI 即时水准与趋势、现金水位、存货与应收天数、关键告警。',
              操作: '1. 切换公司别与月份筛选区间；2. 点击 KPI 卡片右上角诊断按钮可进入异常诊断与 AI 归因；3. 底部告警列表可一键进入对应模块处理。',
              输出: '每日首选决策总览，快速掌握企业财务健康度。' },
        en: { Purpose: 'One-page financial ops dashboard: overview cards, KPI levels & trends, cash position, inventory/AR days, key alerts.',
              Operation: '1. Switch BU and month filters; 2. Click the diagnostic button on any KPI card for anomaly diagnosis & AI attribution; 3. Alert list at bottom links to action modules.',
              Output: 'Daily decision cockpit — quick health check of the enterprise.' }
    },
    dashboardImport: {
        zh: { 功能: '导入财务仪表板资料：把仪表板依赖的 4 张资料表（财务摘要、发票明细、现金安全水位、同业标杆）集中成一份 Excel，提供模板下载、资料导出与批量导入。',
              操作: '1. 先「下载导入模板」，在 4 张资料表工作表内逐行填写（第 1~3 行为表头请勿更动，示例行 bu_no=SAMPLE 会被忽略）；2. 选择文件后先点「校验」只检查不写库；3. 确认无误再「开始导入」；4. 需要修改现行资料时，先用「导出」按公司别/年月导出，改完再导入。',
              输出: '仪表板来源资料的一站式维护：导入结果逐表回报成功/失败行数与错误原因，导出文件可直接再导入。' },
        en: { Purpose: 'Import dashboard data: bundle the 4 source tables backing the dashboard (finance summary, invoice details, cash safe level, industry benchmark) into one Excel, with template download, data export and batch import.',
              Operation: '1. Download the template and fill rows in the 4 data sheets (rows 1-3 are headers; the bu_no=SAMPLE row is ignored); 2. Choose the file and run "Validate" (no DB write); 3. Run "Start import" when clean; 4. To edit existing data, export by BU/month first, edit, then import back.',
              Output: 'One-stop maintenance of dashboard source data: per-table success/failure counts with row-level errors; exported files can be re-imported directly.' }
    },
    actions: {
        zh: { 功能: '行动追踪中心：把告警、诊断、风险评估衍生的问题转成可跟催的改善行动，含负责人、截止日与进度。',
              操作: '1. 新增或编辑行动卡；2. 标记进度状态与截止日倒数；3. 关联原始告警或诊断报告，形成闭环。',
              输出: '问题闭环追踪：告警 → 行动 → 验收，并可按责任人汇总待办。' },
        en: { Purpose: 'Action tracker: convert issues from alerts, diagnosis and risk review into follow-up actions with owner, due date and progress.',
              Operation: '1. Create/edit action cards; 2. Mark progress and count down due dates; 3. Link back to the originating alert or diagnosis.',
              Output: 'Closed-loop tracking: Alert → Action → Acceptance, summarised by owner.' }
    },
    alerts: {
        zh: { 功能: '预警通知中心：即时告警列表、日报规则管理、财务 KPI 规则管理。每条规则右侧 ❓ 按钮可查看该规则的详细说明。',
              操作: '1. 🔔 告警列表：按网域筛选、标记已读、一键建立行动；2. 📋 日报规则：主管维护门槛与开关；3. 📈 财务 KPI 规则：财务维护门槛、比较方向与预警对象。',
              输出: '即时应处理的告警清单、规则维护入口，以及转行动追踪的通道。' },
        en: { Purpose: 'Alert Center: real-time alert list, daily-report rule management and financial KPI rule management. The ❓ button on each rule row opens a detailed rule guide.',
              Operation: '1. 🔔 Alert list: domain filter, mark read, create action; 2. 📋 Daily report rules (manager): thresholds and toggles; 3. 📈 Financial KPI rules: thresholds, comparison direction and recipients.',
              Output: 'A prioritised alert queue, rule maintenance entry, and a path to the action tracker.' }
    },
    drilldown: {
        zh: { 功能: '多维度下钻分析：从汇总报表数字逐层拆解到公司别、部门、科目、单据与凭证明细。',
              操作: '1. 在汇总数据上点击数值进入下一层；2. 用顶部面包屑返回上层；3. 可切换下钻维度（期间 / 科目 / 部门 / 往来对象）。',
              输出: '任一汇总数字的完整追溯路径与明细依据，便于查账与解释差异。' },
        en: { Purpose: 'Multi-dimensional drill-down: decompose summary figures into BU, department, account, document and voucher detail.',
              Operation: '1. Click a figure to drill into the next level; 2. Use the breadcrumb to go back; 3. Switch dimension (period / account / department / counterparty).',
              Output: 'A full traceability path and supporting detail for any summary number.' }
    },
    cashForecast: {
        zh: { 功能: '未来 13 周现金流预测：点估计 + Monte Carlo 概率分布 + 压力测试（营收下滑 / 成本上升）。',
              操作: '1. 拉动顶部压力测试滑杆调整情境；2. Overall Risk Level 显示 Monte Carlo 综合风险等级；3. 13-Week Cash Balance Trend 显示点估计与概率区间；4. 可设定安全水位。',
              输出: '未来 13 周现金余额预测、风险等级与最差情境下的现金缺口金额。' },
        en: { Purpose: '13-week cash-flow forecast: point estimate + Monte Carlo probability + stress test (revenue drop / cost rise).',
              Operation: '1. Drag stress-test sliders; 2. Overall Risk Level shows the Monte Carlo composite grade; 3. 13-Week Cash Balance Trend shows point estimate vs. probability bands; 4. Set a safe water level.',
              Output: '13-week cash position forecast, risk grade and worst-case cash gap.' }
    },
    mgmtAccounting: {
        zh: { 功能: '管理会计：成本中心归集、共同费用分摊与内部管理报表，支撑经营决策而非对外报表。',
              操作: '1. 选定公司别与期间；2. 维护分摊规则与分摊基础；3. 生成管理口径的成本与利润表。',
              输出: '部门 / 成本中心管理损益、分摊后成本结构与同比环比差异。' },
        en: { Purpose: 'Management accounting: cost-centre collection, shared-cost allocation and internal management reports.',
              Operation: '1. Select BU and period; 2. Maintain allocation rules and bases; 3. Generate management-basis cost and P&L reports.',
              Output: 'Department/cost-centre management P&L, allocated cost structure and period-over-period variances.' }
    },
    budget: {
        zh: { 功能: '年度预算编制、部门间分配与实际 vs 预算差异分析。',
              操作: '1. 顶部选定预算年度与公司别；2. 按部门编制并送审；3. 与实际财务数自动比对，查看差异原因。',
              输出: '预算工作底稿、审批状态与「实际 vs 预算」差异报表。' },
        en: { Purpose: 'Annual budget preparation, departmental allocation and actual-vs-budget variance analysis.',
              Operation: '1. Select budget year and BU; 2. Prepare by department and submit for approval; 3. Auto-compare with actuals and review variance reasons.',
              Output: 'Budget worksheet, approval status and actual-vs-budget variance report.' }
    },
    rollingBudget: {
        zh: { 功能: '滚动预算：按季度滚动更新未来四个季度预测，并与实际发生数持续校正。',
              操作: '1. 选择滚动基准月；2. 调整未来季度假设；3. 锁定版本并与实际数比对。',
              输出: '滚动版本预测、季度修正轨迹与预测准确度对比。' },
        en: { Purpose: 'Rolling budget: quarterly re-forecast of the next four quarters, continuously calibrated against actuals.',
              Operation: '1. Choose the rolling base month; 2. Adjust future-quarter assumptions; 3. Lock a version and compare with actuals.',
              Output: 'Rolling forecast versions, quarterly revision trail and forecast accuracy comparison.' }
    },
    consolidation: {
        zh: { 功能: '合并报表：多公司别数据汇总、内部交易与往来抵消、合并资产负债表与损益表。',
              操作: '1. 选择合并范围与期间；2. 维护内部交易与抵消分录；3. 执行合并并检查抵消差异。',
              输出: '合并资产负债表、合并损益表与抵消明细。' },
        en: { Purpose: 'Consolidation: aggregate multiple BUs, eliminate intercompany transactions and balances, produce consolidated statements.',
              Operation: '1. Select consolidation scope and period; 2. Maintain intercompany transactions and elimination entries; 3. Run consolidation and check elimination differences.',
              Output: 'Consolidated balance sheet, consolidated P&L and elimination detail.' }
    },
    fxExposure: {
        zh: { 功能: '汇率敞口与对冲：按币别统计应收、应付、借款与承诺的净敞口，并记录对冲工具。',
              操作: '1. 选择期间与币别；2. 检视各币别净敞口与汇率敏感度；3. 登记远期 / 选择权等对冲方案。',
              输出: '币别净敞口表、汇率变动敏感度估算与对冲覆盖率。' },
        en: { Purpose: 'FX exposure & hedging: net exposure by currency across AR, AP, loans and commitments, plus hedge instruments.',
              Operation: '1. Select period and currency; 2. Review net exposure and FX sensitivity; 3. Record forwards/options hedging.',
              Output: 'Net exposure by currency, FX sensitivity estimate and hedge coverage ratio.' }
    },
    taxPlanning: {
        zh: { 功能: '税务筹划与风险：测算不同交易结构下的税负，识别高风险税务事项并提出优化建议。',
              操作: '1. 选择税别与情境；2. 输入或调整关键参数；3. 比对不同方案的税负与风险等级。',
              输出: '方案税负对比、税务风险提示与筹划建议（需专业复核后执行）。' },
        en: { Purpose: 'Tax planning & risk: compare tax burden across structures, flag high-risk items and propose optimisation.',
              Operation: '1. Select tax type and scenario; 2. Input or adjust key parameters; 3. Compare tax burden and risk level across options.',
              Output: 'Option comparison, tax risk flags and planning suggestions (subject to professional review).' }
    },
    taxCompliance: {
        zh: { 功能: '税务与合规管理：申报周期追踪、税率与门槛校验、合规文件与稽核记录留存。',
              操作: '1. 查看当期应申报税种与到期日；2. 上传申报与缴纳凭证；3. 处理系统标记的合规风险项。',
              输出: '申报行事历、合规检查结果与可追溯的稽核底稿。' },
        en: { Purpose: 'Tax & compliance: filing-cycle tracking, rate/threshold validation, and retention of compliance documents and audit trail.',
              Operation: '1. Review current-period filings and due dates; 2. Upload filing and payment evidence; 3. Resolve flagged compliance risks.',
              Output: 'Filing calendar, compliance check results and an auditable working paper trail.' }
    },
    strategy: {
        zh: { 功能: '战略目标与平衡计分卡：把财务、客户、流程、学习成长四构面目标量化并追踪达成率。',
              操作: '1. 维护年度目标与衡量指标；2. 设定目标值与权重；3. 定期更新实际值并查看达成率。',
              输出: '四构面计分卡、目标达成率与落后指标清单。' },
        en: { Purpose: 'Strategic objectives & Balanced Scorecard: quantify and track financial, customer, process and learning perspectives.',
              Operation: '1. Maintain annual objectives and measures; 2. Set targets and weights; 3. Update actuals periodically and review attainment.',
              Output: 'Four-perspective scorecard, attainment rates and a list of lagging measures.' }
    },
    investment: {
        zh: { 功能: '投资与资本配置：项目现金流量建模，计算 NPV、IRR、回收期并做资本排程。',
              操作: '1. 建立投资项目与现金流假设；2. 设定折现率；3. 比较多个项目的报酬与风险后排序。',
              输出: '项目评价指标、资本配置优先级与投资组合汇总。' },
        en: { Purpose: 'Investment & capital allocation: model project cash flows, compute NPV / IRR / payback and rank capital deployment.',
              Operation: '1. Create investment cases and cash-flow assumptions; 2. Set the discount rate; 3. Compare and rank projects by return and risk.',
              Output: 'Project metrics, capital allocation priority and portfolio summary.' }
    },
    cashLiquidity: {
        zh: { 功能: '资金与流动性结构分析：流动比率 / 速动比率 / 现金比率三层防线，搭配应收与存货周转天数。',
              操作: '1. 切换公司别与月份；2. 查看比率图表与警戒线；3. 可下钻应收帐龄与存货库龄细节。',
              输出: '三层流动性指标、应收/存货天数与历史趋势。' },
        en: { Purpose: 'Liquidity structure analysis: current / quick / cash ratio as three lines of defence, with AR and inventory days.',
              Operation: '1. Switch BU and month; 2. Review ratios and warning lines; 3. Drill down to AR aging and inventory aging.',
              Output: 'Three-tier liquidity ratios, AR/inventory days and historical trend.' }
    },
    aiqa: {
        zh: { 功能: 'AI 问答：用自然语言询问财务数据与制度问题，系统结合当前数据生成回答与依据。',
              操作: '1. 输入问题（可指定公司别与期间）；2. 查看回答与引用的数据来源；3. 可追问细化。',
              输出: '自然语言答案、数据依据与可延伸的追问建议（AI 结果需人工复核）。' },
        en: { Purpose: 'AI Q&A: ask financial and policy questions in natural language; answers are grounded on current data.',
              Operation: '1. Type a question (optionally specify BU and period); 2. Review the answer and cited data; 3. Ask follow-ups.',
              Output: 'Natural-language answer, data evidence and suggested follow-ups (AI output requires human review).' }
    },
    scenario: {
        zh: { 功能: '财务情景模拟：调整营收、成本、汇率、利率等假设，测算对关键财务指标的冲击。',
              操作: '1. 设定基准公司与月份；2. 调整情景参数（如营收 ±%、成本 ±%）；3. 点击「执行模拟」；4. 保存方案并与基准对比。',
              输出: '各情景下 KPI 变化幅度、敏感度排序与已保存方案对照表。' },
        en: { Purpose: 'Financial scenario simulation: adjust revenue, cost, FX and rate assumptions to quantify the impact on key metrics.',
              Operation: '1. Set base BU and month; 2. Adjust scenario parameters (e.g. revenue ±%, cost ±%); 3. Click "Run simulation"; 4. Save the case and compare with baseline.',
              Output: 'KPI deltas per scenario, sensitivity ranking and a comparison of saved cases.' }
    },
    warRoom: {
        zh: { 功能: '战情看板：以阶段化视图集中呈现经营关键指标、异常项与需决策事项，适合会议投屏。',
              操作: '1. 选择公司与期间；2. 依阶段切换视图；3. 点击异常项直接跳转对应模块处理。',
              输出: '会议用的一页式经营战情总览与待决策清单。' },
        en: { Purpose: 'War room: a staged view of critical operating metrics, exceptions and decisions — suited for meeting projection.',
              Operation: '1. Select company and period; 2. Switch stage views; 3. Click an exception to jump to the owning module.',
              Output: 'A one-page operating war-room view and decision list for meetings.' }
    },
    boardPack: {
        zh: { 功能: '董事会报告包：自动汇总财务摘要、KPI、风险与重大事项，生成可交付的报告包并留存生成记录。',
              操作: '1. 选择公司与报告期间；2. 勾选纳入章节；3. 生成报告包并下载；4. 在生成记录中回溯历史版本。',
              输出: '董事会报告包文件、章节清单与生成历史记录。' },
        en: { Purpose: 'Board pack: auto-assemble financial summary, KPIs, risks and material items into a deliverable pack with generation history.',
              Operation: '1. Select company and reporting period; 2. Choose sections to include; 3. Generate and download; 4. Review past versions in generation history.',
              Output: 'Board pack file, section list and generation history.' }
    },
    projectProfit: {
        zh: { 功能: '项目损益：按项目归集收入、直接成本与分摊费用，计算项目毛利与净利，并追踪预算执行。',
              操作: '1. 选择项目与期间；2. 维护收入与成本归属；3. 在页签间切换查看汇总、明细与差异；4. 右上角 📖 可打开操作手册。',
              输出: '项目损益表、毛利/净利率与预算差异分析。' },
        en: { Purpose: 'Project P&L: collect revenue, direct cost and allocated expense per project, compute gross/net profit and track budget execution.',
              Operation: '1. Select project and period; 2. Maintain revenue and cost attribution; 3. Switch tabs for summary, detail and variance; 4. Top-right 📖 opens the manual.',
              Output: 'Project P&L, gross/net margin and budget variance analysis.' }
    },
    hrEfficiency: {
        zh: { 功能: '组织人效分析：人均营收、人均利润、人力成本占比与人效趋势，支持部门间对比。',
              操作: '1. 选择公司别与期间；2. 切换部门维度查看排名；3. 点击指标查看趋势与驱动因素。',
              输出: '人效指标矩阵、部门排名与人效趋势图。' },
        en: { Purpose: 'HR efficiency: revenue and profit per head, labour cost ratio and productivity trend, with department comparison.',
              Operation: '1. Select BU and period; 2. Switch to department dimension for ranking; 3. Click a metric for trend and drivers.',
              Output: 'Efficiency metric matrix, department ranking and trend chart.' }
    },
    benchmark: {
        zh: { 功能: '同业标杆维护：维护各产业 KPI 的分位数基准，供本企业与同业水准对比。',
              操作: '1. 选择 KPI 与产业；2. 维护 P10/P25/中位数/P75/P90；3. 保存后于分析页面显示对标结果。',
              输出: 'KPI 分位数基准表与对标差距分析。' },
        en: { Purpose: 'Industry benchmark maintenance: keep percentile baselines per industry KPI for peer comparison.',
              Operation: '1. Select KPI and industry; 2. Maintain P10/P25/median/P75/P90; 3. Save and view benchmarking results in analysis pages.',
              Output: 'Percentile baseline table and gap-to-benchmark analysis.' }
    },
    profitAnalysis: {
        zh: { 功能: '多维盈利分析：按产品、客户、业务单位、期间拆解毛利与净利贡献。',
              操作: '1. 选定公司别与期间；2. 切换分析维度（产品 / 客户 / 部门）；3. 检视贡献排名与结构变化。',
              输出: '毛利 / 净利贡献分解、结构与趋势变化。' },
        en: { Purpose: 'Multi-dimensional profitability: break down gross and net profit contribution by product, customer, BU and period.',
              Operation: '1. Select BU and period; 2. Switch dimension (product / customer / department); 3. Review contribution ranking and structural shift.',
              Output: 'Gross/net profit contribution breakdown and structural trend.' }
    },
    inventoryTurnover: {
        zh: { 功能: '库存周转分析：周转率与周转天数、呆滞库存识别与库存结构分析。',
              操作: '1. 选择公司别与期间；2. 查看周转率与天数趋势；3. 检视呆滞与高库龄明细。',
              输出: '库存周转指标、呆滞库存清单与改善优先级。' },
        en: { Purpose: 'Inventory turnover: turnover ratio and days, slow-moving identification and inventory structure analysis.',
              Operation: '1. Select BU and period; 2. Review turnover ratio and days trend; 3. Inspect slow-moving and aged inventory detail.',
              Output: 'Turnover metrics, slow-moving list and improvement priorities.' }
    },
    po: {
        zh: { 功能: '采购单管理：采购单建立、查询与状态追踪，并作为三单匹配的源头单据。',
              操作: '1. 新增或汇入采购单；2. 按供应商、日期、状态筛选；3. 查看明细并与收货、发票比对。',
              输出: '采购单清单、状态追踪与后续匹配依据。' },
        en: { Purpose: 'Purchase order management: create, query and track POs — the source document for 3-way matching.',
              Operation: '1. Create or import POs; 2. Filter by supplier, date, status; 3. Review detail and compare with receipts and invoices.',
              Output: 'PO list, status tracking and matching evidence.' }
    },
    so: {
        zh: { 功能: '销售订单管理与信用检查：新单自动检查客户信用额度、逾期应收与超期付款纪录。',
              操作: '1. 建立销售订单时自动弹出信用审查结果；2. 触及信用阈值可走特批流程；3. 支持批量汇入并自动标示风险。',
              输出: '订单风险标示、信用额度即时检查结果与特批入口。' },
        en: { Purpose: 'Sales order management with automated credit check: customer limit, overdue AR and payment history.',
              Operation: '1. Auto credit check on SO creation; 2. Escalation workflow when a threshold is hit; 3. Batch import with automatic risk tagging.',
              Output: 'SO risk flags, real-time credit check result and escalation entry.' }
    },
    preorder: {
        zh: { 功能: '销售预估订单：记录尚未确认的客户需求预估，用于备货与产能规划。',
              操作: '1. 新增预估订单并填写预估交期；2. 维护预估数量与金额；3. 转为正式销售订单后自动结案。',
              输出: '预估订单清单、需求汇总与转正式单追踪。' },
        en: { Purpose: 'Sales pre-orders: record unconfirmed customer demand estimates for stocking and capacity planning.',
              Operation: '1. Create a pre-order with expected delivery date; 2. Maintain estimated quantity and amount; 3. Auto-close once converted to a sales order.',
              Output: 'Pre-order list, demand summary and conversion tracking.' }
    },
    dn: {
        zh: { 功能: 'SO 交货单：依销售订单出货，记录实际交货数量与日期，作为收入确认与应收立帐依据。',
              操作: '1. 由销售订单产生交货单；2. 填写实际出货数量与日期；3. 确认后进入立帐流程。',
              输出: '交货单记录、未交量追踪与立帐依据。' },
        en: { Purpose: 'SO delivery notes: ship against sales orders, record actual quantity and date — the basis for revenue recognition and AR.',
              Operation: '1. Generate a delivery note from the SO; 2. Enter actual shipped quantity and date; 3. Confirm to enter billing.',
              Output: 'Delivery records, open-quantity tracking and billing evidence.' }
    },
    tempPo: {
        zh: { 功能: 'PO 暂存：尚未确认的采购单暂存区，可编辑后再正式生效。',
              操作: '1. 上传或新增暂存采购单；2. 修改后再确认为正式采购单；3. 可批量清除无效暂存资料。',
              输出: '暂存采购单清单与转正式单的状态追踪。' },
        en: { Purpose: 'PO staging area: hold unconfirmed purchase orders for editing before they go live.',
              Operation: '1. Upload or create staged POs; 2. Edit then confirm as formal POs; 3. Bulk-clean invalid staged data.',
              Output: 'Staged PO list and conversion status tracking.' }
    },
    salesCredit: {
        zh: { 功能: '销售履约与信用：客户信用额度、履约进度、逾期与冻结状态的一体化管理。',
              操作: '1. 查询客户信用额度与已用额度；2. 检视订单履约进度与逾期情况；3. 调整或冻结信用额度。',
              输出: '客户信用总表、履约进度与风险冻结清单。' },
        en: { Purpose: 'Sales fulfilment & credit: manage customer credit limits, fulfilment progress, overdue and hold status in one place.',
              Operation: '1. Query credit limit and utilisation; 2. Review fulfilment progress and overdue; 3. Adjust or freeze limits.',
              Output: 'Customer credit summary, fulfilment progress and hold list.' }
    },
    approvals: {
        zh: { 功能: '审批中心：付款请求、采购请求、合约变更、预算调整等单据的待办与历史。',
              操作: '1. 待办页签显示需自己审批的单据；2. 可按单据类型、金额、申请人筛选；3. 点选单据进入详情审批或退回。',
              输出: '审批处理记录、审批历史与可追溯的签核轨迹。' },
        en: { Purpose: 'Approval hub: pending and historical approvals for payment requests, purchase requests, contract changes and budget adjustments.',
              Operation: '1. Pending tab shows items awaiting your approval; 2. Filter by type, amount, requester; 3. Open a document to approve or return.',
              Output: 'Approval records, history and a traceable sign-off trail.' }
    },
    expense: {
        zh: { 功能: '费用报销与预算控管：费用单上传、审批流程与部门预算扣减即时同步。',
              操作: '1. 上传费用单据与金额；2. 系统自动检查预算余额；3. 超预算需额外审批；4. 主管可检视团队费用分布。',
              输出: '费用单据、预算控管状态与部门费用分析。' },
        en: { Purpose: 'Expense reimbursement with budget control: upload, approval workflow and real-time budget deduction.',
              Operation: '1. Upload receipts and amounts; 2. Automatic budget check; 3. Over-budget items require extra approval; 4. Manager view of team expense breakdown.',
              Output: 'Expense records, budget control status and department expense analysis.' }
    },
    payRequest: {
        zh: { 功能: '付款申请：供应商付款与费用付款的统一申请入口，串接审批与付款执行。',
              操作: '1. 新增付款申请并选择付款对象与用途；2. 附上发票或合约依据；3. 送出后于审批中心签核，通过后进入付款。',
              输出: '付款申请单、审批状态与付款执行追踪。' },
        en: { Purpose: 'Payment requests: a single entry for supplier and expense payments, linked to approval and payment execution.',
              Operation: '1. Create a request with payee and purpose; 2. Attach invoice or contract evidence; 3. Submit for approval, then proceed to payment.',
              Output: 'Payment requests, approval status and payment execution tracking.' }
    },
    closing: {
        zh: { 功能: '关账管理：月结关账检核清单、关账状态控制与关账后调整的稽核纪录。',
              操作: '1. 选择关账期间；2. 逐项勾稽检核清单；3. 确认关账或申请重开；4. 查看关账异常提示。',
              输出: '关账检核结果、期间锁定状态与关账稽核轨迹。' },
        en: { Purpose: 'Period close: month-end checklist, close-status control and audit trail for post-close adjustments.',
              Operation: '1. Select the closing period; 2. Work through the checklist; 3. Confirm close or request reopen; 4. Review exception notices.',
              Output: 'Checklist results, period lock status and close audit trail.' }
    },
    prRequest: {
        zh: { 功能: '采购申请：需求部门提出采购需求，经审批后转为采购单。',
              操作: '1. 填写品项、数量、需求日期与预算来源；2. 送出审批；3. 通过后一键转采购单。',
              输出: '采购申请单、审批状态与转采购单追踪。' },
        en: { Purpose: 'Purchase requests: departments raise demand, which converts to a PO after approval.',
              Operation: '1. Enter item, quantity, required date and budget source; 2. Submit for approval; 3. Convert to a PO once approved.',
              Output: 'PR records, approval status and PO conversion tracking.' }
    },
    poMatch: {
        zh: { 功能: 'PO 三单匹配：采购单、收货单与发票三方比对，自动标示数量与金额差异。',
              操作: '1. 选择待匹配的采购单；2. 系统自动带出收货与发票资料；3. 处理差异或标记例外后确认匹配。',
              输出: '三单匹配结果、差异清单与可付款确认。' },
        en: { Purpose: '3-way match: compare PO, goods receipt and invoice, automatically flagging quantity and amount differences.',
              Operation: '1. Select the PO to match; 2. Receipt and invoice data are pulled automatically; 3. Resolve differences or mark exceptions, then confirm.',
              Output: 'Match results, difference list and payment readiness.' }
    },
    cash: {
        zh: { 功能: '现金日记账：按日记录银行与现金收支，反映实际资金流入流出。',
              操作: '1. 选择帐户与月份；2. 新增或汇入收支记录；3. 与银行对帐单核对差异。',
              输出: '现金日记账、帐户余额与对帐差异。' },
        en: { Purpose: 'Cash journal: daily bank and cash receipts/payments reflecting actual cash movement.',
              Operation: '1. Select account and month; 2. Add or import entries; 3. Reconcile against bank statements.',
              Output: 'Cash journal, account balances and reconciliation differences.' }
    },
    invoice: {
        zh: { 功能: '发票管理：销项与进项发票登记、状态追踪，并与应收应付串接。',
              操作: '1. 新增或汇入发票；2. 维护开立、作废与兑奖状态；3. 与订单、付款单勾稽。',
              输出: '发票清单、未开票与未收款追踪。' },
        en: { Purpose: 'Invoice management: register output and input invoices, track status and link to AR/AP.',
              Operation: '1. Add or import invoices; 2. Maintain issued / void status; 3. Reconcile against orders and payments.',
              Output: 'Invoice list, un-invoiced and uncollected tracking.' }
    },
    pay: {
        zh: { 功能: '付款明细：实际付款执行记录，含付款日期、对象、金额与银行帐户。',
              操作: '1. 选择期间与付款对象；2. 检视付款明细与对应单据；3. 与付款申请勾稽确认。',
              输出: '付款明细清单、付款汇总与勾稽结果。' },
        en: { Purpose: 'Payment detail: actual payment execution records with date, payee, amount and bank account.',
              Operation: '1. Select period and payee; 2. Review payment lines and linked documents; 3. Reconcile with payment requests.',
              Output: 'Payment detail list, payment summary and reconciliation result.' }
    },
    check: {
        zh: { 功能: '票据管理：应收与应付票据的收付、兑现与到期追踪。',
              操作: '1. 登记票据号码、金额与到期日；2. 标记已兑现或退票；3. 查看即将到期清单。',
              输出: '票据台账、到期提醒与兑现状态。' },
        en: { Purpose: 'Cheque/note management: track notes receivable and payable, their clearing and maturity.',
              Operation: '1. Register note number, amount and maturity; 2. Mark cleared or dishonoured; 3. Review upcoming maturities.',
              Output: 'Note register, maturity reminders and clearing status.' }
    },
    bank: {
        zh: { 功能: '银行贷款：借款额度、期限、利率与还款计划的维护与追踪。',
              操作: '1. 新增贷款并选择类型（短期 / 长期 / 外汇）；2. 维护利率与还款计划；3. 查看剩余额度与利息估算。',
              输出: '贷款清单、还款计划与利息负担估算。' },
        en: { Purpose: 'Bank loans: maintain and track facilities, tenor, interest rate and repayment schedule.',
              Operation: '1. Add a loan with type (short-term / long-term / FX); 2. Maintain rate and repayment plan; 3. Review remaining facility and interest estimate.',
              Output: 'Loan list, repayment schedule and interest burden estimate.' }
    },
    arMatch: {
        zh: { 功能: '收款核销：把银行收款与应收帐款逐笔勾稽核销。',
              操作: '1. 选择收款记录；2. 系统建议可核销的应收单据；3. 确认核销或拆分核销。',
              输出: '核销结果、未核销收款与应收余额更新。' },
        en: { Purpose: 'Receipt matching: apply bank receipts against open AR invoices line by line.',
              Operation: '1. Select a receipt; 2. The system suggests matchable invoices; 3. Confirm or split the match.',
              Output: 'Match results, unmatched receipts and updated AR balances.' }
    },
    arap: {
        zh: { 功能: '应收应付总览：应收与应付余额、帐龄分布与到期结构。',
              操作: '1. 切换公司别与期间；2. 查看应收 / 应付帐龄表；3. 点选往来对象查看明细。',
              输出: '应收应付余额表、帐龄分布与到期分析。' },
        en: { Purpose: 'AR/AP overview: receivable and payable balances, aging distribution and maturity structure.',
              Operation: '1. Switch BU and period; 2. Review AR/AP aging; 3. Click a counterparty for detail.',
              Output: 'AR/AP balance table, aging distribution and maturity analysis.' }
    },
    arSmart: {
        zh: { 功能: 'AR 智能催收：应收帐龄分级、催收行动建议与催收进度追踪。',
              操作: '1. 检视客户帐龄与催收优先级分数；2. 系统建议最佳催收策略（电话 / 邮件 / 拜访）；3. 记录每次互动与回复。',
              输出: '催收行动建议、催收率追踪与高风险客户预警。' },
        en: { Purpose: 'Smart AR collection: aging tiers, suggested collection actions and progress tracking.',
              Operation: '1. Review customer aging and priority score; 2. System recommends a strategy (phone / email / visit); 3. Log each interaction and response.',
              Output: 'Collection plan, collection-rate tracking and high-risk customer alerts.' }
    },
    dataQuality: {
        zh: { 功能: '数据质量扫描：自动检查主档与交易资料的完整性、重复性与口径一致性。',
              操作: '1. 执行扫描；2. 查看问题分类与影响笔数；3. 逐项修正或标记忽略。',
              输出: '数据质量问题清单、影响范围与修正进度。' },
        en: { Purpose: 'Data quality scan: automatically check completeness, duplication and consistency of master and transaction data.',
              Operation: '1. Run the scan; 2. Review issue categories and affected record counts; 3. Fix or dismiss each item.',
              Output: 'Issue list, impact scope and remediation progress.' }
    },
    codeTable: {
        zh: { 功能: '系统码表管理：维护下拉选项与代码值（如币别、贷款类型、费用类别），供各模块共用。',
              操作: '1. 选择码表类型；2. 新增或编辑代码值与说明；3. 停用不再使用的代码。',
              输出: '统一码表资料，确保各模块下拉选项一致。' },
        en: { Purpose: 'System code tables: maintain dropdown options and code values (currency, loan type, expense category) shared across modules.',
              Operation: '1. Select a code table; 2. Add or edit code value and description; 3. Deactivate obsolete codes.',
              Output: 'Centralised code data keeping dropdowns consistent across modules.' }
    },
    audit: {
        zh: { 功能: '操作审计：记录使用者关键操作（新增、修改、删除、审批）的时间、对象与内容。',
              操作: '1. 按使用者、模块、时间区间筛选；2. 查看操作前后差异；3. 可汇出审计报表。',
              输出: '可追溯的操作轨迹与审计报表。' },
        en: { Purpose: 'Operation audit: log critical user actions (create, update, delete, approve) with time, object and content.',
              Operation: '1. Filter by user, module and time range; 2. Review before/after differences; 3. Export audit reports.',
              Output: 'A traceable action trail and audit reports.' }
    },
    llmAudit: {
        zh: { 功能: 'AI 治理：记录 AI 问答与归因的调用、提示词、回覆与人工复核结果。',
              操作: '1. 依时间或使用者筛选调用记录；2. 查看提示词与回覆内容；3. 标记采纳或不采纳并填注意见。',
              输出: 'AI 调用轨迹、复核结果与治理合规证据。' },
        en: { Purpose: 'AI governance: record AI Q&A and attribution calls, prompts, responses and human review outcomes.',
              Operation: '1. Filter calls by time or user; 2. Review prompt and response; 3. Mark accepted/rejected with comments.',
              Output: 'AI call trail, review outcomes and governance evidence.' }
    },
    dailyReport: {
        zh: { 功能: '工作日报表：员工每日工作项目与工时填报、主管检视与异常标示。',
              操作: '1. 选择当日或补录日期；2. 逐笔填写工作项目、工时与进度；3. 主管版本可检视团队日报与工时异常。',
              输出: '每日工时纪录、团队工时汇总与异常标示。' },
        en: { Purpose: 'Daily work reports: employees log daily work items and hours; managers review and flag anomalies.',
              Operation: '1. Select today or a make-up date; 2. Log work item, hours and progress; 3. Manager view: team reports and anomaly flags.',
              Output: 'Daily hours records, team summary and anomaly flags.' }
    },
    dailyReportUnfinished: {
        zh: { 功能: '工作未完成分析：统计未按期完成的工作项目，分析落后原因与人力分布。',
              操作: '1. 选择月份与部门；2. 查看未完成清单与延宕天数；3. 按人员或项目汇总分析。',
              输出: '未完成工作清单、延宕分析与改善重点。' },
        en: { Purpose: 'Unfinished work analysis: count overdue work items and analyse delay reasons and workload distribution.',
              Operation: '1. Select month and department; 2. Review the unfinished list and delay days; 3. Summarise by person or project.',
              Output: 'Unfinished work list, delay analysis and improvement focus.' }
    },
    summary: {
        zh: { 功能: '财务摘要：以关键数字与图表浓缩当期财务表现，适合快速汇报。',
              操作: '1. 选择公司别与期间；2. 浏览营收、成本、利润与现金摘要；3. 点击数字可下钻明细。',
              输出: '一页式财务摘要与关键变动说明。' },
        en: { Purpose: 'Financial summary: condense current-period performance into key figures and charts for quick reporting.',
              Operation: '1. Select BU and period; 2. Review revenue, cost, profit and cash summary; 3. Click a figure to drill down.',
              Output: 'One-page financial summary with key movement explanations.' }
    },
    report: {
        zh: { 功能: '三大报表：资产负债表、损益表、现金流量表的查询与期间对比。',
              操作: '1. 选择公司别与期间；2. 切换报表页签；3. 可切换期间对比并下钻科目明细。',
              输出: '三大报表数据、期间对比与科目明细。' },
        en: { Purpose: 'Three financial statements: query and compare balance sheet, income statement and cash-flow statement.',
              Operation: '1. Select BU and period; 2. Switch statement tabs; 3. Compare periods and drill into account detail.',
              Output: 'Statement data, period comparison and account detail.' }
    },
    risk: {
        zh: { 功能: '风险预警：Z1/Z2/BZ 破产风险、信用风险矩阵、供应商集中度与外汇报表敞口。',
              操作: '1. 顶部显示企业综合风险等级；2. 切换风险类别卡片（信用 / 市场 / 营运 / 财务）；3. 点击风险因子查看驱动力与改善建议。',
              输出: '企业风险地图、风险驱动因子与改善行动建议。' },
        en: { Purpose: 'Risk alerts: Z1/Z2/BZ bankruptcy risk, credit risk matrix, supplier concentration and FX exposure.',
              Operation: '1. The top card shows the composite risk level; 2. Switch category cards (credit / market / operations / financial); 3. Click a factor for drivers and remediation.',
              Output: 'Risk map, risk drivers and remediation suggestions.' }
    },
    forecast: {
        zh: { 功能: '财务预测：以历史趋势与假设推估未来期间营收、成本与利润。',
              操作: '1. 选择预测基准期间；2. 调整成长率等假设；3. 查看预测结果与历史实际值对比。',
              输出: '未来期间财务预测与预测误差回顾。' },
        en: { Purpose: 'Financial forecasting: project future revenue, cost and profit from history and assumptions.',
              Operation: '1. Select the base period; 2. Adjust growth assumptions; 3. Compare forecast against historical actuals.',
              Output: 'Forward-looking projections and forecast error review.' }
    },
    trend: {
        zh: { 功能: '年度趋势：多年期关键财务指标的走势与结构性变化。',
              操作: '1. 选择公司与指标；2. 切换年度区间；3. 查看趋势线与同比变化。',
              输出: '多年趋势图、同比与年复合成长率。' },
        en: { Purpose: 'Annual trend: multi-year trajectory and structural change of key financial metrics.',
              Operation: '1. Select company and metrics; 2. Switch year range; 3. Review trend lines and YoY changes.',
              Output: 'Multi-year trend charts, YoY and CAGR.' }
    },
    monthly: {
        zh: { 功能: '月度项目：按月份汇总的项目执行与损益状况，用于月度经营检视。',
              操作: '1. 选择月份；2. 查看各项目进度与损益；3. 点选项目进入明细。',
              输出: '月度项目汇总、进度与损益检视表。' },
        en: { Purpose: 'Monthly projects: monthly roll-up of project execution and P&L for operating review.',
              Operation: '1. Select a month; 2. Review each project\'s progress and P&L; 3. Click a project for detail.',
              Output: 'Monthly project summary, progress and P&L review table.' }
    },
    bep: {
        zh: { 功能: '损益平衡分析：计算损益两平点、边际贡献与安全边际，并做多产品组合分析。',
              操作: '1. 输入固定成本与变动成本结构；2. 设定售价与销量假设；3. 查看两平销量、两平营收与安全边际。',
              输出: '损益两平点、边际贡献率与安全边际分析。' },
        en: { Purpose: 'Break-even analysis: compute break-even point, contribution margin and margin of safety, including multi-product mix.',
              Operation: '1. Enter fixed and variable cost structure; 2. Set price and volume assumptions; 3. Review break-even volume, revenue and safety margin.',
              Output: 'Break-even point, contribution margin ratio and margin of safety.' }
    },
    account: {
        zh: { 功能: '账户明细：银行与现金帐户的余额与逐笔交易明细查询。',
              操作: '1. 选择帐户与期间；2. 查看逐笔收支；3. 与日记账、对帐单核对。',
              输出: '帐户余额、交易明细与对帐差异。' },
        en: { Purpose: 'Account detail: balances and transaction-level detail for bank and cash accounts.',
              Operation: '1. Select account and period; 2. Review each movement; 3. Reconcile with journal and statements.',
              Output: 'Account balances, transaction detail and reconciliation differences.' }
    },
    finance: {
        zh: { 功能: '财务入账／报税：把业务单据转换为会计分录，并准备报税所需资料。',
              操作: '1. 选择待入账单据；2. 确认借贷科目与金额；3. 批次入账后产出报税底稿。',
              输出: '会计分录、入账批次结果与报税底稿。' },
        en: { Purpose: 'Bookkeeping / tax filing prep: convert business documents into journal entries and prepare filing data.',
              Operation: '1. Select documents to post; 2. Confirm debit/credit accounts and amounts; 3. Post in batch and produce filing worksheets.',
              Output: 'Journal entries, posting batch results and filing worksheets.' }
    },
    tax: {
        zh: { 功能: '电子化报税：当期税额计算、申报表产出与申报状态追踪。',
              操作: '1. 选择税别与申报期间；2. 系统自动带出计算基础；3. 确认税额后产出申报表并记录申报状态。',
              输出: '税额计算结果、申报表与申报状态追踪。' },
        en: { Purpose: 'E-filing: compute current-period tax, produce filing forms and track filing status.',
              Operation: '1. Select tax type and filing period; 2. The system pulls the computation base; 3. Confirm the amount, produce forms and record status.',
              Output: 'Tax computation, filing forms and filing status tracking.' }
    },
    xitems: {
        zh: { 功能: '库存减值：依库龄与净可实现价值评估存货减值，产出减值分录依据。',
              操作: '1. 选择期间与存货类别；2. 检视库龄与跌价评估；3. 确认减值金额并产出分录。',
              输出: '存货减值评估表、减值金额与分录依据。' },
        en: { Purpose: 'Inventory impairment: assess impairment by aging and net realisable value, producing the basis for entries.',
              Operation: '1. Select period and inventory category; 2. Review aging and NRV assessment; 3. Confirm the impairment amount and generate entries.',
              Output: 'Impairment assessment, amount and journal basis.' }
    },
    yg001: {
        zh: { 功能: 'YG001 KPI 预警指标：以仪表板形式呈现各 KPI 当前值、门槛与超限状态。',
              操作: '1. 选择公司别与期间；2. 检视各 KPI 灯号与超限幅度；3. 点击指标查看趋势与明细。',
              输出: 'KPI 预警总览、超限清单与下钻入口。' },
        en: { Purpose: 'YG001 KPI warning indicators: dashboard view of each KPI\'s value, threshold and breach status.',
              Operation: '1. Select BU and period; 2. Review signal lights and breach magnitude; 3. Click a KPI for trend and detail.',
              Output: 'KPI warning overview, breach list and drill-down entry.' }
    },
    yg002: {
        zh: { 功能: 'YG002 KPI 指标管理：维护 KPI 定义、计算公式、门槛值与适用公司别。',
              操作: '1. 选择 KPI 类别；2. 编辑公式、门槛与比较方向；3. 保存后即时套用到预警判断。',
              输出: 'KPI 定义与门槛主档，供预警与仪表板共用。' },
        en: { Purpose: 'YG002 KPI management: maintain KPI definitions, formulas, thresholds and applicable BUs.',
              Operation: '1. Select KPI category; 2. Edit formula, threshold and comparison direction; 3. Save to apply immediately to alert evaluation.',
              Output: 'KPI definition and threshold master shared by alerts and dashboards.' }
    },
    yg003: {
        zh: { 功能: 'YG003 报表异常甄别：自动扫描报表数据的异常波动、勾稽不符与异常分录。',
              操作: '1. 选择期间与报表；2. 查看系统标记的异常项与严重度；3. 逐项确认、标注原因或转行动。',
              输出: '报表异常清单、严重度分级与处理状态。' },
        en: { Purpose: 'YG003 report anomaly detection: scan for abnormal fluctuations, reconciliation breaks and unusual entries.',
              Operation: '1. Select period and statement; 2. Review flagged anomalies and severity; 3. Confirm, annotate reason or convert to an action.',
              Output: 'Anomaly list, severity grading and handling status.' }
    },
    yg004: {
        zh: { 功能: 'YG004 预测模型分析：比较各预测模型的准确度，并给出推荐模型与预测区间。',
              操作: '1. 选择指标与历史区间；2. 比较各模型误差；3. 查看推荐模型与未来预测区间。',
              输出: '模型准确度对比、推荐模型与预测区间。' },
        en: { Purpose: 'YG004 forecast model analysis: compare model accuracy and recommend a model with prediction intervals.',
              Operation: '1. Select metric and history range; 2. Compare model errors; 3. Review the recommended model and forecast interval.',
              Output: 'Model accuracy comparison, recommended model and prediction interval.' }
    },
    batch: {
        zh: { 功能: '批次管线：资料汇入、清洗、计算的批次作业编排与执行状态监控。',
              操作: '1. 选择批次流程；2. 依步骤执行并查看日志；3. 失败步骤可重跑或检视错误原因。',
              输出: '批次执行结果、日志与错误清单。' },
        en: { Purpose: 'Batch pipeline: orchestrate and monitor data import, cleansing and computation jobs.',
              Operation: '1. Select the pipeline; 2. Run step by step and review logs; 3. Re-run failed steps or inspect errors.',
              Output: 'Execution results, logs and error list.' }
    },
    integration: {
        zh: { 功能: '第三方资料整合：外部系统（ERP、银行、税务）资料的对接设定与同步状态。',
              操作: '1. 维护资料来源与连结参数；2. 测试连线；3. 执行同步并查看同步日志。',
              输出: '整合设定、同步结果与失败重试纪录。' },
        en: { Purpose: 'Third-party integration: configure and monitor data exchange with external systems (ERP, bank, tax).',
              Operation: '1. Maintain source and connection parameters; 2. Test the connection; 3. Run sync and review logs.',
              Output: 'Integration settings, sync results and retry records.' }
    },
    system: {
        zh: { 功能: '系统设定：系统参数、公司别与期间设定、显示偏好等基础配置。',
              操作: '1. 选择设定类别；2. 修改参数并保存；3. 部分参数需重新登入生效。',
              输出: '系统参数设定结果与生效状态。' },
        en: { Purpose: 'System settings: system parameters, BU and period setup, display preferences and other base configuration.',
              Operation: '1. Select a settings category; 2. Change and save; 3. Some parameters require re-login to take effect.',
              Output: 'Saved system parameters and their effective status.' }
    },
    user: {
        zh: { 功能: '使用者管理：帐号建立、角色指派、启用停用与密码重设。',
              操作: '1. 新增使用者并指派角色；2. 维护公司别与资料范围；3. 停用离职帐号。',
              输出: '使用者清单、角色指派与帐号状态。' },
        en: { Purpose: 'User management: create accounts, assign roles, enable/disable and reset passwords.',
              Operation: '1. Create a user and assign a role; 2. Maintain BU and data scope; 3. Disable departed accounts.',
              Output: 'User list, role assignment and account status.' }
    },
    permission: {
        zh: { 功能: '功能权限：以角色为单位的模块存取权限矩阵维护。',
              操作: '1. 选择角色；2. 勾选可存取的模块；3. 保存后使用者下次登入即生效。',
              输出: '角色权限矩阵与各角色可存取模块清单。' },
        en: { Purpose: 'Function permissions: maintain the module access matrix by role.',
              Operation: '1. Select a role; 2. Tick accessible modules; 3. Save — effective at next login.',
              Output: 'Role permission matrix and accessible-module list per role.' }
    },
    kpi: {
        zh: { 功能: 'KPI 门槛：维护各 KPI 的警戒门槛、比较方向与预警开关。',
              操作: '1. 选择公司别与 KPI；2. 设定门槛值与比较方向（高于 / 低于）；3. 开启或关闭预警。',
              输出: 'KPI 门槛设定，直接驱动财务 KPI 预警的判断结果。' },
        en: { Purpose: 'KPI thresholds: maintain warning thresholds, comparison direction and alert switches per KPI.',
              Operation: '1. Select BU and KPI; 2. Set threshold and direction (above / below); 3. Enable or disable alerting.',
              Output: 'KPI threshold settings that directly drive financial KPI alert evaluation.' }
    },
    branch: {
        zh: { 功能: '分公司：公司别主档维护，含公司名称、币别、期间与关帐设定。',
              操作: '1. 新增或编辑公司别；2. 设定功能币别与会计期间；3. 停用不再使用的公司别。',
              输出: '公司别主档，供全系统筛选与合并使用。' },
        en: { Purpose: 'Branches: maintain the BU master with name, currency, period and closing settings.',
              Operation: '1. Create or edit a BU; 2. Set functional currency and accounting period; 3. Deactivate obsolete BUs.',
              Output: 'BU master used by filters and consolidation across the system.' }
    },
    relation: {
        zh: { 功能: '往来对象：客户与供应商主档维护，含信用额度、付款条件与联络资讯。',
              操作: '1. 新增或编辑往来对象；2. 设定信用额度与付款条件；3. 停用不再交易的对象。',
              输出: '客户 / 供应商主档，供订单、应收应付与信用检查使用。' },
        en: { Purpose: 'Counterparties: maintain customer and supplier masters with credit limit, payment terms and contacts.',
              Operation: '1. Create or edit a counterparty; 2. Set credit limit and payment terms; 3. Deactivate inactive parties.',
              Output: 'Customer/supplier master used by orders, AR/AP and credit checks.' }
    },
    contracts: {
        zh: { 功能: '合同主档：合同基本资料、期间、金额与关联单据的集中管理。',
              操作: '1. 新增合同并上传附件；2. 维护起讫日、金额与付款条件；3. 关联采购单、销售订单与付款。',
              输出: '合同清单、到期提醒与关联单据追踪。' },
        en: { Purpose: 'Contract master: centralise contract basics, term, amount and related documents.',
              Operation: '1. Create a contract and upload attachments; 2. Maintain dates, amount and payment terms; 3. Link POs, SOs and payments.',
              Output: 'Contract list, expiry reminders and linked-document tracking.' }
    },
    voiceChat: {
        zh: { 功能: 'AI 语音助手：以语音或文字与 AI 自由对话，支援语音输入（ASR 转文字）与语音朗读（TTS），使用系统预设 LLM 服务商。',
              操作: '1. 在输入框打字或点 🎤 录音说话，录音会自动转成文字送出；2. 开启「自动朗读」后，AI 回覆会以语音播出（可点 🔊 重播）；3. 对话历史保留于本机，可点「清空」重新开始；4. 右上角状态点显示 LLM / ASR / TTS 是否就绪。',
              输出: 'AI 文字回覆与（可选）语音朗读；本模块为纯自由对话，不附带财务数据上下文，AI 结果需人工复核。' },
        en: { Purpose: 'AI Voice Assistant: chat freely with AI by voice or text, with speech-to-text (ASR) input and text-to-speech (TTS) playback, using the system default LLM provider.',
              Operation: '1. Type in the box or tap 🎤 to speak — your voice is transcribed to text automatically; 2. Turn on "Auto-read aloud" to hear AI replies spoken back (tap 🔊 to replay); 3. Chat history is kept locally; tap "Clear" to start over; 4. Status dots at top-right show whether LLM / ASR / TTS are ready.',
              Output: 'AI text replies and optional voice playback; this is free-form chat without financial-data context, so AI output requires human review.' }
    }
};

window.MODULE_TITLES = {
    zh: {
        dashboard: '仪表板总览', actions: '行动追踪', alerts: '预警通知中心', drilldown: '多维下钻分析',
        cashForecast: '现金预测', mgmtAccounting: '管理会计', budget: '预算编制', rollingBudget: '滚动预算',
        consolidation: '合并报表', fxExposure: '汇率敞口/对冲', taxPlanning: '税务筹划/风险', taxCompliance: '税务与合规管理',
        strategy: '战略目标/平衡计分卡', investment: '投资与资本配置', cashLiquidity: '资金与流动性管理', aiqa: 'AI 问答',
        scenario: '财务情景模拟', warRoom: '战情看板', boardPack: '董事会报告包', projectProfit: '项目损益',
        hrEfficiency: '组织人效分析', benchmark: '同业标杆维护', profitAnalysis: '多维盈利分析', inventoryTurnover: '库存周转',
        po: '采购单 PO', so: '销售订单 SO', preorder: '销售预估订单', dn: 'SO 交货单', tempPo: 'PO 暂存',
        salesCredit: '销售履约与信用', approvals: '审批中心', expense: '费用报销', payRequest: '付款申请',
        closing: '关账管理', prRequest: '采购申请', poMatch: 'PO 三单匹配', cash: '现金日记账', invoice: '发票管理',
        pay: '付款明细', check: '票据管理', bank: '银行贷款', arMatch: '收款核销', arap: '应收应付',
        arSmart: 'AR 智能催收', dataQuality: '数据质量扫描', codeTable: '系统码表管理', audit: '操作审计',
        llmAudit: 'AI 治理', dailyReport: '工作日报表', dailyReportUnfinished: '工作未完成分析', summary: '财务摘要',
        report: '三大报表', risk: '风险预警', forecast: '财务预测', trend: '年度趋势', monthly: '月度项目',
        bep: '损益平衡分析', account: '账户明细', finance: '财务入账／报税', tax: '电子化报税', xitems: '库存减值',
        yg001: 'YG001 KPI 预警指标', yg002: 'YG002 KPI 指标管理', yg003: 'YG003 报表异常甄别', yg004: 'YG004 预测模型分析',
        batch: '批次管线', integration: '第三方资料整合', system: '系统设定', user: '使用者管理',
        permission: '功能权限', kpi: 'KPI 门槛', branch: '分公司', relation: '往来对象', contracts: '合同主档', voiceChat: 'AI 语音助手'
    },
    en: {
        dashboard: 'Dashboard', actions: 'Action Tracker', alerts: 'Alert Center', drilldown: 'Multi-dimensional Drill-down',
        cashForecast: 'Cash Forecast', mgmtAccounting: 'Management Accounting', budget: 'Budget', rollingBudget: 'Rolling Budget',
        consolidation: 'Consolidation', fxExposure: 'FX Exposure / Hedging', taxPlanning: 'Tax Planning / Risk', taxCompliance: 'Tax & Compliance',
        strategy: 'Strategy & Balanced Scorecard', investment: 'Investment & Capital Allocation', cashLiquidity: 'Liquidity Management', aiqa: 'AI Q&A',
        scenario: 'Financial Scenario Simulation', warRoom: 'War Room', boardPack: 'Board Pack', projectProfit: 'Project P&L',
        hrEfficiency: 'Org HR Efficiency', benchmark: 'Industry Benchmark', profitAnalysis: 'Multi-dimensional Profitability', inventoryTurnover: 'Inventory Turnover',
        po: 'Purchase Orders (PO)', so: 'Sales Orders (SO)', preorder: 'Sales Pre-orders', dn: 'SO Delivery Notes', tempPo: 'PO Staging',
        salesCredit: 'Sales Fulfilment & Credit', approvals: 'Approvals', expense: 'Expense Reimbursement', payRequest: 'Payment Requests',
        closing: 'Period Close', prRequest: 'Purchase Requests', poMatch: '3-Way Match', cash: 'Cash Journal', invoice: 'Invoice Management',
        pay: 'Payment Detail', check: 'Cheque Management', bank: 'Bank Loans', arMatch: 'Receipt Matching', arap: 'AR / AP',
        arSmart: 'Smart AR Collection', dataQuality: 'Data Quality Scan', codeTable: 'System Code Tables', audit: 'Operation Audit',
        llmAudit: 'AI Governance', dailyReport: 'Daily Work Report', dailyReportUnfinished: 'Unfinished Work Analysis', summary: 'Financial Summary',
        report: 'Three Financial Statements', risk: 'Risk Alerts', forecast: 'Financial Forecast', trend: 'Annual Trend', monthly: 'Monthly Projects',
        bep: 'Break-even Analysis', account: 'Account Detail', finance: 'Bookkeeping / Tax Prep', tax: 'E-Filing', xitems: 'Inventory Impairment',
        yg001: 'YG001 KPI Warning Indicators', yg002: 'YG002 KPI Management', yg003: 'YG003 Report Anomaly Detection', yg004: 'YG004 Forecast Model Analysis',
        batch: 'Batch Pipeline', integration: 'Third-party Integration', system: 'System Settings', user: 'User Management',
        permission: 'Function Permissions', kpi: 'KPI Thresholds', branch: 'Branches', relation: 'Counterparties', contracts: 'Contract Master', voiceChat: 'AI Voice Assistant'
    }
};
