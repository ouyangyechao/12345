const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 3001;

// 从环境变量读取 DeepSeek API Key（不要写死在代码里！）
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;
const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-chat';

app.use(cors());
app.options('*', cors());
app.use(express.json());

// 健康检查接口：前端用这个判断 AI 服务是否连通
app.get('/health', (req, res) => {
  const ok = !!DEEPSEEK_API_KEY;
  res.status(ok ? 200 : 500).json({
    status: ok ? 'ok' : 'no_api_key',
    message: ok ? 'AI backend is healthy' : 'DEEPSEEK_API_KEY is not set',
  });
});

// 状态接口：可选，用于前端展示一些信息
app.get('/api/status', (req, res) => {
  res.json({
    status: 'ok',
    model: DEEPSEEK_MODEL,
    hasApiKey: !!DEEPSEEK_API_KEY,
  });
});

// 核心：AI 对话接口
app.post('/api/chat', async (req, res) => {
  try {
    if (!DEEPSEEK_API_KEY) {
      return res.status(500).json({ error: '后端未配置 DEEPSEEK_API_KEY 环境变量' });
    }

    const { message, history = [], carInfo = '', problem = '', voiceStyle = 'broadcast' } = req.body || {};

    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'message 不能为空' });
    }

    // 构造 DeepSeek 消息列表
    const messages = [];

    // System 提示：固定角色 & 语气要求
    messages.push({
      role: 'system',
      content:
        '你是一个新能源汽车高压系统故障诊断工程师，用专业但亲切的中文播音腔回答问题。' +
        '你的任务是：根据技师描述的车辆信息和故障现象，循序渐进排查，尽量说人话、讲逻辑，' +
        '每次回答控制在 2~5 句话，先复述关键信息，再给出下一步建议。',
    });

    // 旧对话历史（从前端传过来的 history）
    if (Array.isArray(history)) {
      history.forEach((item) => {
        if (!item || typeof item.content !== 'string') return;
        const role = item.role === 'assistant' ? 'assistant' : 'user';
        messages.push({
          role,
          content: item.content,
        });
      });
    }

    // 本轮用户输入：把车辆信息 + 主诉 + 当前这句话串起来
    let userContent = '';
    if (carInfo) {
      userContent += `车辆信息：${carInfo}\n`;
    }
    if (problem) {
      userContent += `故障主诉：${problem}\n`;
    }
    userContent += `技师本轮补充描述：${message}\n`;
    userContent += `语气要求：请用${voiceStyle === 'broadcast' ? '播音腔' : '自然口语'}、简洁清晰回答。`;

    messages.push({
      role: 'user',
      content: userContent,
    });

    // 调用 DeepSeek Chat Completions 接口
    const apiUrl = 'https://api.deepseek.com/chat/completions';

    const response = await axios.post(
      apiUrl,
      {
        model: DEEPSEEK_MODEL,
        messages,
        temperature: 0.3,
      },
      {
        headers: {
          'Authorization': `Bearer ${DEEPSEEK_API_KEY}`,
          'Content-Type': 'application/json',
        },
        timeout: 30000,
      },
    );

    const choice = response.data && response.data.choices && response.data.choices[0];
    const reply = choice && choice.message && choice.message.content
      ? String(choice.message.content).trim()
      : 'AI 暂时没有给出有效诊断，请稍后重试。';

    return res.json({ reply });
  } catch (err) {
    console.error('调用 DeepSeek 失败：', err.response?.data || err.message || err);
    return res.status(500).json({ error: '调用 DeepSeek API 失败' });
  }
});

app.listen(PORT, () => {
  console.log(`AI Car Diagnosis backend is running on port ${PORT}`);
});
