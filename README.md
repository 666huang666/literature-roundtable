# 文献圆桌

请四位学术人格小动物当读伴，陪你读同一篇论文。

打开页面，粘贴摘要或正文，再选四只小动物上桌，或点「一键组局」按论文类型配齐四族。原文每句都能点开看中文译文；每只小动物按自己的读法模板交一张发言卡（核心判断 + 2–4 个专属小标题的正文块 + 原文引用）。它们会互问一轮，你也能向任意一位举手提问，或点「我不同意」。收桌时整理成《阅读收获卡》：结论、可改进方向、能拿来做什么、延伸选题、开放问题。


## 运行环境

- Node.js 18 及以上，只用来起本地服务，不装任何依赖
- 现代浏览器：Chrome、Edge、Firefox、Safari


## 内容来源

论文拆解、圆桌分工、逐句中文译文、四张发言卡、互问、举手回应、反对回应、附议回应、单读摘要、收获卡都在运行时调千问生成，页面上标「AI 实时生成」。没配 Key 时每次生成都会报错，页面会提示缺 Key（本地请设环境变量 `DEEPSEEK_API_KEY`；刊头已不再提供「模型设置」按钮）。

## 内置示例论文

三篇都是真实文献，正文取自出版方摘要与开放获取全文节选，节选时去掉了正文里的文献引用标记。

| 编号 | 论文 | 题录 | 许可 |
| --- | --- | --- | --- |
| p1 | Changes in morphological and physiological traits of urban trees in response to elevated temperatures within an Urban Heat Island | Martínez-Villa JA 等，Tree Physiology，2024，DOI 10.1093/treephys/tpae145 | CC BY |
| p2 | Retrieve-Then-Verify for Evaluating Evidence Support and Hallucination in Large Language Model-Generated Medical Information | Liang Z 等，JMIR AI，2026，DOI 10.2196/93761 | CC BY |
| p3 | Experiences of Health Research Data Sharing Among Researchers in Sub-Saharan Africa | Sukums F 等，JMIR Formative Research，2025，DOI 10.2196/69411 | CC BY |



## 目录

```
public/
  index.html      页面骨架
  styles.css      版式与四族配色
  js/util.js      句子切分、引用校验、数字护栏
  js/personas.js  24 人格权威数据（任务书 4.3 节原样导出）
  js/papers.js    三篇内置示例论文
  js/prompts.js   角色设定与各步 prompt
  js/pipeline.js  三段式流水线
  js/state.js     会话状态与 localStorage
  js/render.js    渲染
  js/main.js      事件与输入
server.js         零依赖本地服务：静态托管 + /api/chat 转发
start.bat         一键启动
docs/             项目介绍文档、演示脚本、自测报告
```



## 第二步「下一步」自动开桌

- 选人上桌页底部的「下一步：原文解剖（自动开桌）」与页头「开圆桌」共用一个动作：先跳到原文解剖，再调用 `openRoundtable()` 跑完整轮，生成结束前停在该步。
- 实现位置：`public/js/render.js` 的 `ensureFeet()`（第 2 步按钮改为 `data-act="open-roundtable"`）与 `public/js/main.js` 的开圆桌分支（补了空论文 / 席位不满的即时报错提示）。
- 本改动与答辩路演 PPT 一起交付；发布后线上入口才会生效。

## 提示词与说话样式

- 24 位角色各有一张「声音卡」（`public/js/prompts.js` 的 `VOICE`）：起手路数、着眼点、句式语气、常用比方、绝不这么说、整卡字数预算。字数和字段配比按角色与族群单独算（`cardShape`），不再共用一套 120–220 字的模板。
- 开桌前多一步「圆桌分工」：AI 先给四位各分一个不重样的切口与 2–3 个优先依据句，再写发言卡；分工记在讨论时间线上。分工失败不影响开桌。
- 发言卡正文（reason + application + audience + actions）实测 325–689 字，平均约 437 字；互答、举手、反对、补充、附议的回答长度按角色话量缩放。
- 统一的「说话要求」参考 GitHub 上 blader/humanizer、LifelongLazyLearner/qu-ai-wei、larashero3-dotcom/lieflat-less-ai-tone 三个技能整理（只借鉴写作规则，没有使用代码），并结合本地去 AI 味技能整理禁用词表。
- 原文解剖按「问题 / 方法 / 证据 / 结论 / 局限 / 未归类」六类给句子上色，左栏五块、右侧句子与卡片里的引用同色；顶部有图例和每类句数。英文与数字优先 Times New Roman，正文色加深。
- 引用校验、数字护栏、推测标注保持不变。改动与实测记录见 `docs/项目介绍文档.md`、`docs/自测报告.md`。

## 引用与推测的护栏

- 原文在本地切成带编号的句子（S1、S2……），编号由程序生成，模型只能从中挑
- 模型给的引用要过两道校验：编号存在，引文是该编号句里逐字出现的片段
- 数字护栏：正文里出现的百分比、温度、样本量等数字必须能在原文里找到
- 校验不过的引用撤掉，对应内容降级标「推测」，并在卡片上写明原因

## 已知边界

- 原文超过 12000 字或 160 句时只取前面部分，页面会提示
