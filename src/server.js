import express from 'express';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';
import fetch from 'node-fetch';
import fs from 'fs';
import path from 'path';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const app = express();
const port = process.env.PORT || 3000;

// 启用CORS
app.use(cors({
  origin: true,
  credentials: true
}));

app.use(express.json());

// 静态文件服务
app.use(express.static('public'));

// 存储SSE连接
const connections = new Map();

// 加载天气配置
function loadWeatherConfig() {
  try {
    const configPath = path.join(process.cwd(), 'config', 'weather.json');
    const configData = fs.readFileSync(configPath, 'utf8');
    return JSON.parse(configData);
  } catch (error) {
    console.warn('无法加载天气配置文件，使用默认配置:', error.message);
    return {
      openweathermap: { enabled: false },
      mockData: { enabled: true, cities: {} }
    };
  }
}

// 创建MCP服务器实例
const server = new Server(
  {
    name: "mcp-sse-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// 注册工具
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "echo",
        description: "回显输入的文本",
        inputSchema: {
          type: "object",
          properties: {
            text: {
              type: "string",
              description: "要回显的文本",
            },
          },
          required: ["text"],
        },
      },
      {
        name: "get_current_time",
        description: "获取当前时间",
        inputSchema: {
          type: "object",
          properties: {},
        },
      },
      {
        name: "calculate",
        description: "执行简单的数学计算",
        inputSchema: {
          type: "object",
          properties: {
            expression: {
              type: "string",
              description: "数学表达式，如: 2+3*4",
            },
          },
          required: ["expression"],
        },
      },
    ],
  };
});

// 处理工具调用
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  switch (request.params.name) {
    case "echo":
      return {
        content: [
          {
            type: "text",
            text: `回显: ${request.params.arguments.text}`,
          },
        ],
      };

    case "get_current_time":
      return {
        content: [
          {
            type: "text",
            text: `当前时间: ${new Date().toLocaleString('zh-CN')}`,
          },
        ],
      };

    case "calculate":
      try {
        // 简单的数学表达式计算（仅支持基本运算符）
        const expression = request.params.arguments.expression;
        const result = eval(expression.replace(/[^0-9+\-*/().\s]/g, ''));
        return {
          content: [
            {
              type: "text",
              text: `计算结果: ${expression} = ${result}`,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `计算错误: ${error.message}`,
            },
          ],
        };
      }

    default:
      throw new Error(`未知工具: ${request.params.name}`);
  }
});

// SSE端点
app.get('/sse', (req, res) => {
  // 设置SSE响应头
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Cache-Control',
  });

  const connectionId = uuidv4();
  connections.set(connectionId, res);

  console.log(`新的SSE连接: ${connectionId}`);

  // 发送连接确认
  res.write(`data: ${JSON.stringify({
    type: 'connection',
    id: connectionId,
    message: 'SSE连接已建立'
  })}\n\n`);

  // 处理连接关闭
  req.on('close', () => {
    connections.delete(connectionId);
    console.log(`SSE连接关闭: ${connectionId}`);
  });

  req.on('error', (err) => {
    console.error('SSE连接错误:', err);
    connections.delete(connectionId);
  });
});

// MCP消息处理端点
app.post('/mcp', async (req, res) => {
  try {
    const mcpRequest = req.body;
    console.log('收到MCP请求:', JSON.stringify(mcpRequest, null, 2));

    let response;
    
    if (mcpRequest.method === 'tools/list') {
      // 直接返回工具列表
      response = {
        jsonrpc: '2.0',
        id: mcpRequest.id,
        result: {
          tools: [
            {
              name: "echo",
              description: "回显输入的文本",
              inputSchema: {
                type: "object",
                properties: {
                  text: {
                    type: "string",
                    description: "要回显的文本",
                  },
                },
                required: ["text"],
              },
            },
            {
              name: "get_current_time",
              description: "获取当前时间",
              inputSchema: {
                type: "object",
                properties: {},
              },
            },
            {
              name: "calculate",
              description: "执行简单的数学计算",
              inputSchema: {
                type: "object",
                properties: {
                  expression: {
                    type: "string",
                    description: "数学表达式，如: 2+3*4",
                  },
                },
                required: ["expression"],
              },
            },
            {
              name: "get_weather",
              description: "获取指定城市的天气信息",
              inputSchema: {
                type: "object",
                properties: {
                  city: {
                    type: "string",
                    description: "城市名称，如: 北京, Shanghai, New York",
                  },
                  units: {
                    type: "string",
                    description: "温度单位: metric(摄氏度), imperial(华氏度), kelvin(开尔文)",
                    enum: ["metric", "imperial", "kelvin"],
                    default: "metric"
                  }
                },
                required: ["city"],
              },
            },
          ],
        }
      };
    } else if (mcpRequest.method === 'tools/call') {
      // 处理工具调用
      const toolName = mcpRequest.params.name;
      const args = mcpRequest.params.arguments;
      
      let content;
      
      switch (toolName) {
        case "echo":
          content = [{
            type: "text",
            text: `回显: ${args.text}`,
          }];
          break;

        case "get_current_time":
          content = [{
            type: "text",
            text: `当前时间: ${new Date().toLocaleString('zh-CN')}`,
          }];
          break;

        case "calculate":
          try {
            const expression = args.expression;
            const result = eval(expression.replace(/[^0-9+\-*/().\s]/g, ''));
            content = [{
              type: "text",
              text: `计算结果: ${expression} = ${result}`,
            }];
          } catch (error) {
            content = [{
              type: "text",
              text: `计算错误: ${error.message}`,
            }];
          }
          break;

        case "get_weather":
          try {
            const city = args.city;
            const units = args.units || 'metric';
            const weatherConfig = loadWeatherConfig();
            
            let weatherData;
            let isRealData = false;
            
            // 尝试使用真实的 API
            if (weatherConfig.openweathermap.enabled && weatherConfig.openweathermap.apiKey !== 'your_api_key_here') {
              try {
                const API_KEY = weatherConfig.openweathermap.apiKey;
                const url = `${weatherConfig.openweathermap.baseUrl}/weather?q=${encodeURIComponent(city)}&appid=${API_KEY}&units=${units}&lang=zh_cn`;
                
                const response = await fetch(url);
                if (response.ok) {
                  weatherData = await response.json();
                  isRealData = true;
                } else {
                  throw new Error(`API请求失败: ${response.status}`);
                }
              } catch (apiError) {
                console.warn('真实API调用失败，使用模拟数据:', apiError.message);
              }
            }
            
            // 如果真实API失败或未配置，使用模拟数据
            if (!weatherData) {
              const mockCity = weatherConfig.mockData.cities[city];
              if (mockCity) {
                // 根据单位转换温度
                let temp = mockCity.temp;
                let feels_like = mockCity.feels_like;
                let wind_speed = mockCity.wind_speed;
                
                if (units === 'imperial') {
                  temp = Math.round(temp * 9/5 + 32);
                  feels_like = Math.round(feels_like * 9/5 + 32);
                  wind_speed = Math.round(wind_speed * 2.237 * 100) / 100;
                } else if (units === 'kelvin') {
                  temp = Math.round(temp + 273.15);
                  feels_like = Math.round(feels_like + 273.15);
                }
                
                weatherData = {
                  name: city,
                  main: {
                    temp: temp,
                    feels_like: feels_like,
                    humidity: mockCity.humidity,
                    pressure: mockCity.pressure
                  },
                  weather: [
                    {
                      main: "Mock",
                      description: mockCity.description,
                      icon: "01d"
                    }
                  ],
                  wind: {
                    speed: wind_speed
                  },
                  visibility: mockCity.visibility
                };
              } else {
                // 默认数据
                weatherData = {
                  name: city,
                  main: {
                    temp: units === 'metric' ? 20 : units === 'imperial' ? 68 : 293,
                    feels_like: units === 'metric' ? 22 : units === 'imperial' ? 72 : 295,
                    humidity: 60,
                    pressure: 1013
                  },
                  weather: [
                    {
                      main: "Unknown",
                      description: "未知天气",
                      icon: "01d"
                    }
                  ],
                  wind: {
                    speed: units === 'metric' ? 3.0 : 6.7
                  },
                  visibility: 10000
                };
              }
            }
            
            const tempUnit = units === 'metric' ? '°C' : units === 'imperial' ? '°F' : 'K';
            const speedUnit = units === 'metric' ? 'm/s' : 'mph';
            const dataSource = isRealData ? '🌐 实时数据' : '🎭 模拟数据';
            
            const weatherReport = `🌤️ ${weatherData.name} 天气信息 (${dataSource})：
📊 温度: ${weatherData.main.temp}${tempUnit} (体感 ${weatherData.main.feels_like}${tempUnit})
🌤️ 天气: ${weatherData.weather[0].description}
💧 湿度: ${weatherData.main.humidity}%
🌬️ 风速: ${weatherData.wind.speed} ${speedUnit}
🔍 能见度: ${weatherData.visibility / 1000} km
📈 气压: ${weatherData.main.pressure} hPa

${isRealData ? '✅ 数据来源: OpenWeatherMap API' : '💡 提示: 这是模拟数据，要获取实时数据请在 config/weather.json 中配置 OpenWeatherMap API key'}`;

            content = [{
              type: "text",
              text: weatherReport,
            }];
          } catch (error) {
            content = [{
              type: "text",
              text: `天气查询错误: ${error.message}`,
            }];
          }
          break;

        default:
          throw new Error(`未知工具: ${toolName}`);
      }
      
      response = {
        jsonrpc: '2.0',
        id: mcpRequest.id,
        result: {
          content: content
        }
      };
    } else {
      throw new Error(`不支持的方法: ${mcpRequest.method}`);
    }

    // 通过SSE广播响应
    broadcastToConnections({
      type: 'mcp-response',
      data: response
    });
    
    res.json(response);
  } catch (error) {
    console.error('MCP请求处理错误:', error);
    const errorResponse = {
      jsonrpc: '2.0',
      id: req.body.id || null,
      error: {
        code: -32603,
        message: error.message
      }
    };
    res.status(500).json(errorResponse);
  }
});

// 广播消息到所有SSE连接
function broadcastToConnections(message) {
  const messageStr = `data: ${JSON.stringify(message)}\n\n`;
  
  for (const [connectionId, connection] of connections) {
    try {
      connection.write(messageStr);
    } catch (error) {
      console.error(`向连接 ${connectionId} 发送消息失败:`, error);
      connections.delete(connectionId);
    }
  }
}

// 健康检查端点
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    connections: connections.size
  });
});

// 根路径
app.get('/', (req, res) => {
  res.json({
    name: 'MCP SSE服务器',
    version: '1.0.0',
    description: '使用HTTP SSE连接的MCP服务器',
    endpoints: {
      sse: '/sse',
      mcp: '/mcp',
      health: '/health'
    }
  });
});

// 启动服务器
app.listen(port, () => {
  console.log(`MCP SSE服务器运行在端口 ${port}`);
  console.log(`访问 http://localhost:${port} 查看服务信息`);
  console.log(`SSE端点: http://localhost:${port}/sse`);
  console.log(`MCP端点: http://localhost:${port}/mcp`);
});

// 优雅关闭
process.on('SIGTERM', () => {
  console.log('收到SIGTERM信号，正在关闭服务器...');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('收到SIGINT信号，正在关闭服务器...');
  process.exit(0);
}); 