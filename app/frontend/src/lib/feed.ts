export interface FeedItem {
  id: string;
  title: string;
  summary: string;
  author: string;
  image: string;
  meta: string;
}

const CDN = 'https://mgx-backend-cdn.metadl.com/generate/images/1694538/2026-12-17';

/** Sample apps visitors can browse for inspiration. Titles describe the app; nothing here is generated. */
export const DISCOVER_ITEMS: FeedItem[] = [
  {
    id: 'd-pomodoro',
    title: '番茄钟',
    summary: '25 分钟专注计时，四轮后自动进入长休息，圆环进度一目了然。',
    author: 'Iris 计划 / Alex 构建',
    image: `${CDN}/4pw4cjqcanmq/feed-pomodoro.png`,
    meta: '专注 · 计时',
  },
  {
    id: 'd-todo',
    title: '待办清单',
    summary: '新增、勾选、删除一步到位，完成项自动置灰并排在列表末尾。',
    author: 'Iris 计划 / Alex 构建',
    image: `${CDN}/4pw4cwqcanpa/feed-todo.png`,
    meta: '清单 · 效率',
  },
  {
    id: 'd-weather',
    title: '天气卡片',
    summary: '城市切换、温度展示与三日预报，全部用内置模拟数据驱动。',
    author: 'Iris 计划 / Alex 构建',
    image: `${CDN}/4pw4ddicanoq/feed-weather.png`,
    meta: '天气 · 卡片',
  },
  {
    id: 'd-ledger',
    title: '记账小工具',
    summary: '按类目记录支出，实时汇总本月总额并生成简易占比条。',
    author: 'Iris 计划 / Alex 构建',
    image: `${CDN}/4pw4dqicanoa/feed-ledger.png`,
    meta: '记账 · 数据',
  },
  {
    id: 'd-habit',
    title: '习惯打卡',
    summary: '一周七天的打卡网格，连续天数自动累计，漏打一目了然。',
    author: 'Iris 计划 / Alex 构建',
    image: `${CDN}/4pw4d5icannq/feed-habit.png`,
    meta: '习惯 · 打卡',
  },
  {
    id: 'd-countdown',
    title: '倒计时器',
    summary: '自定义时长与快捷预设，结束时给出明显提醒与进度条。',
    author: 'Iris 计划 / Alex 构建',
    image: `${CDN}/4pw4ekicanna/feed-countdown.png`,
    meta: '计时 · 提醒',
  },
];

/** Starting points reused when a visitor wants a template instead of a blank prompt. */
export const TEMPLATE_ITEMS: FeedItem[] = [
  {
    id: 't-portfolio',
    title: '个人作品集',
    summary: '双栏作品陈列，左侧视觉、右侧简介，适合展示 3–6 个作品。',
    author: '模板',
    image: `${CDN}/4pw4exacanmq/template-portfolio.png`,
    meta: '展示 · 排版',
  },
  {
    id: 't-resume',
    title: '在线简历',
    summary: '单页简历结构：个人信息、经历时间线、技能标签，可整体导出。',
    author: '模板',
    image: `${CDN}/4pw4fdycanpa/template-resume.png`,
    meta: '简历 · 单页',
  },
  {
    id: 't-event',
    title: '活动报名页',
    summary: '活动介绍、时间地点、名额进度与报名表单，一屏完成转化。',
    author: '模板',
    image: `${CDN}/4pw4fqycanoq/template-event.png`,
    meta: '活动 · 表单',
  },
  {
    id: 't-pricing',
    title: '定价页',
    summary: '三档方案对比，推荐档高亮，适合产品发布前的价格说明。',
    author: '模板',
    image: `${CDN}/4pw4f5ycanoa/template-pricing.png`,
    meta: '定价 · 对比',
  },
  {
    id: 't-survey',
    title: '问卷表单',
    summary: '多题型问卷：单选、评分、开放题，提交后汇总结果。',
    author: '模板',
    image: `${CDN}/4pw4gkqcannq/template-survey.png`,
    meta: '问卷 · 收集',
  },
  {
    id: 't-login',
    title: '登录页',
    summary: '极简登录卡片，含表单校验与错误提示状态。',
    author: '模板',
    image: `${CDN}/4pw4gxqaanna/template-login.png`,
    meta: '登录 · 表单',
  },
];