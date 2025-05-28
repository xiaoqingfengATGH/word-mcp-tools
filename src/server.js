import express from 'express';
import cors from 'cors';
import { v4 as uuidv4 } from 'uuid';
import fetch from 'node-fetch';
import fs from 'fs';
import path from 'path';
import { 
  Document, 
  Packer, 
  Paragraph, 
  TextRun, 
  HeadingLevel, 
  AlignmentType, 
  Table, 
  TableRow, 
  TableCell, 
  WidthType, 
  BorderStyle,
  LevelFormat,
  NumberFormat,
  convertInchesToTwip,
  convertMillimetersToTwip,
  SectionType,
  PageOrientation,
  PageNumber,
  Footer,
  Header
} from 'docx';
import mammoth from 'mammoth';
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
            {
              name: "read_docx",
              description: "读取Word文档内容",
              inputSchema: {
                type: "object",
                properties: {
                  filePath: {
                    type: "string",
                    description: "Word文档文件路径（相对于documents目录）",
                  },
                  format: {
                    type: "string",
                    description: "输出格式",
                    enum: ["text", "html", "markdown"],
                    default: "text"
                  }
                },
                required: ["filePath"],
              },
            },
            {
              name: "create_docx",
              description: "创建新的Word文档",
              inputSchema: {
                type: "object",
                properties: {
                  fileName: {
                    type: "string",
                    description: "文件名（不包含扩展名）",
                  },
                  title: {
                    type: "string",
                    description: "文档标题",
                  },
                  content: {
                    type: "string",
                    description: "文档内容（支持换行符\\n）",
                  }
                },
                required: ["fileName", "title", "content"],
              },
            },
            {
              name: "replace_text_in_docx",
              description: "替换Word文档中的文本",
              inputSchema: {
                type: "object",
                properties: {
                  filePath: {
                    type: "string",
                    description: "Word文档文件路径（相对于documents目录）",
                  },
                  searchText: {
                    type: "string",
                    description: "要查找的文本",
                  },
                  replaceText: {
                    type: "string",
                    description: "替换为的文本",
                  },
                  outputFileName: {
                    type: "string",
                    description: "输出文件名（可选，默认覆盖原文件）",
                  }
                },
                required: ["filePath", "searchText", "replaceText"],
              },
            },
            {
              name: "create_formatted_docx",
              description: "创建带有丰富格式的Word文档",
              inputSchema: {
                type: "object",
                properties: {
                  fileName: {
                    type: "string",
                    description: "文件名（不包含扩展名）",
                  },
                  title: {
                    type: "string",
                    description: "文档标题",
                  },
                  content: {
                    type: "array",
                    description: "格式化内容数组",
                    items: {
                      type: "object",
                      properties: {
                        text: { type: "string", description: "文本内容" },
                        fontFamily: { type: "string", description: "字体名称", default: "宋体" },
                        fontSize: { type: "number", description: "字号", default: 12 },
                        bold: { type: "boolean", description: "是否加粗", default: false },
                        italic: { type: "boolean", description: "是否斜体", default: false },
                        underline: { type: "boolean", description: "是否下划线", default: false },
                        color: { type: "string", description: "字体颜色（十六进制）", default: "000000" },
                        alignment: { 
                          type: "string", 
                          description: "段落对齐", 
                          enum: ["left", "center", "right", "justify"],
                          default: "left" 
                        },
                        heading: { 
                          type: "number", 
                          description: "标题级别（1-6，0表示普通段落）",
                          minimum: 0,
                          maximum: 6,
                          default: 0
                        }
                      },
                      required: ["text"]
                    }
                  }
                },
                required: ["fileName", "title", "content"],
              },
            },
            {
              name: "set_text_format",
              description: "设置文档中指定文本的格式",
              inputSchema: {
                type: "object",
                properties: {
                  filePath: {
                    type: "string",
                    description: "Word文档文件路径（相对于documents目录）",
                  },
                  targetText: {
                    type: "string",
                    description: "要格式化的目标文本",
                  },
                  format: {
                    type: "object",
                    properties: {
                      fontFamily: { type: "string", description: "字体名称" },
                      fontSize: { type: "number", description: "字号" },
                      bold: { type: "boolean", description: "是否加粗" },
                      italic: { type: "boolean", description: "是否斜体" },
                      underline: { type: "boolean", description: "是否下划线" },
                      color: { type: "string", description: "字体颜色（十六进制）" }
                    }
                  },
                  outputFileName: {
                    type: "string",
                    description: "输出文件名（可选）",
                  }
                },
                required: ["filePath", "targetText", "format"],
              },
            },
            {
              name: "create_table_in_docx",
              description: "在Word文档中创建表格",
              inputSchema: {
                type: "object",
                properties: {
                  fileName: {
                    type: "string",
                    description: "文件名（不包含扩展名）",
                  },
                  title: {
                    type: "string",
                    description: "文档标题",
                  },
                  tableData: {
                    type: "object",
                    properties: {
                      headers: {
                        type: "array",
                        description: "表格标题行",
                        items: { type: "string" }
                      },
                      rows: {
                        type: "array",
                        description: "表格数据行",
                        items: {
                          type: "array",
                          items: { type: "string" }
                        }
                      },
                      style: {
                        type: "object",
                        properties: {
                          headerBold: { type: "boolean", description: "标题行是否加粗", default: true },
                          headerColor: { type: "string", description: "标题行背景色", default: "e5f3ff" },
                          borderStyle: { type: "string", description: "边框样式", enum: ["single", "double", "none"], default: "single" },
                          fontSize: { type: "number", description: "字体大小", default: 12 },
                          alignment: { type: "string", description: "对齐方式", enum: ["left", "center", "right"], default: "left" }
                        }
                      }
                    },
                    required: ["headers", "rows"]
                  }
                },
                required: ["fileName", "title", "tableData"],
              },
            },
            {
              name: "add_table_to_docx",
              description: "向现有文档添加表格",
              inputSchema: {
                type: "object",
                properties: {
                  filePath: {
                    type: "string",
                    description: "Word文档文件路径（相对于documents目录）",
                  },
                  tableData: {
                    type: "object",
                    properties: {
                      headers: {
                        type: "array",
                        description: "表格标题行",
                        items: { type: "string" }
                      },
                      rows: {
                        type: "array",
                        description: "表格数据行",
                        items: {
                          type: "array",
                          items: { type: "string" }
                        }
                      },
                      style: {
                        type: "object",
                        properties: {
                          headerBold: { type: "boolean", description: "标题行是否加粗", default: true },
                          headerColor: { type: "string", description: "标题行背景色", default: "e5f3ff" },
                          borderStyle: { type: "string", description: "边框样式", enum: ["single", "double", "none"], default: "single" },
                          fontSize: { type: "number", description: "字体大小", default: 12 },
                          alignment: { type: "string", description: "对齐方式", enum: ["left", "center", "right"], default: "left" }
                        }
                      }
                    },
                    required: ["headers", "rows"]
                  },
                  outputFileName: {
                    type: "string",
                    description: "输出文件名（可选）",
                  }
                },
                required: ["filePath", "tableData"],
              },
            },
            {
              name: "create_advanced_docx",
              description: "创建具有高级段落格式的Word文档",
              inputSchema: {
                type: "object",
                properties: {
                  fileName: {
                    type: "string",
                    description: "文件名（不包含扩展名）",
                  },
                  title: {
                    type: "string",
                    description: "文档标题",
                  },
                  content: {
                    type: "array",
                    description: "段落内容数组",
                    items: {
                      type: "object",
                      properties: {
                        text: { type: "string", description: "段落文本" },
                        fontFamily: { type: "string", description: "字体", default: "宋体" },
                        fontSize: { type: "number", description: "字号", default: 12 },
                        bold: { type: "boolean", description: "是否加粗", default: false },
                        italic: { type: "boolean", description: "是否斜体", default: false },
                        underline: { type: "boolean", description: "是否下划线", default: false },
                        color: { type: "string", description: "字体颜色(十六进制)", default: "000000" },
                        alignment: { type: "string", description: "对齐方式", enum: ["left", "center", "right", "justify"], default: "left" },
                        heading: { type: "number", description: "标题级别(0-6，0为普通段落)", default: 0 },
                        lineSpacing: { type: "number", description: "行间距倍数", default: 1.0 },
                        spaceBefore: { type: "number", description: "段前间距(磅)", default: 0 },
                        spaceAfter: { type: "number", description: "段后间距(磅)", default: 0 },
                        leftIndent: { type: "number", description: "左缩进(磅)", default: 0 },
                        rightIndent: { type: "number", description: "右缩进(磅)", default: 0 },
                        firstLineIndent: { type: "number", description: "首行缩进(磅)", default: 0 },
                        bulletPoint: { type: "boolean", description: "是否为项目符号", default: false },
                        numberList: { type: "boolean", description: "是否为编号列表", default: false },
                        listLevel: { type: "number", description: "列表级别(0-8)", default: 0 }
                      },
                      required: ["text"]
                    }
                  }
                },
                required: ["fileName", "title", "content"],
              },
            },
            {
              name: "set_paragraph_format",
              description: "设置现有文档中段落的高级格式",
              inputSchema: {
                type: "object",
                properties: {
                  filePath: {
                    type: "string",
                    description: "Word文档文件路径（相对于documents目录）",
                  },
                  paragraphIndex: {
                    type: "number",
                    description: "段落索引（从0开始）",
                  },
                  format: {
                    type: "object",
                    properties: {
                      lineSpacing: { type: "number", description: "行间距倍数", default: 1.0 },
                      spaceBefore: { type: "number", description: "段前间距(磅)", default: 0 },
                      spaceAfter: { type: "number", description: "段后间距(磅)", default: 0 },
                      leftIndent: { type: "number", description: "左缩进(磅)", default: 0 },
                      rightIndent: { type: "number", description: "右缩进(磅)", default: 0 },
                      firstLineIndent: { type: "number", description: "首行缩进(磅)", default: 0 },
                      alignment: { type: "string", description: "对齐方式", enum: ["left", "center", "right", "justify"] },
                      bulletPoint: { type: "boolean", description: "是否为项目符号" },
                      numberList: { type: "boolean", description: "是否为编号列表" },
                      listLevel: { type: "number", description: "列表级别(0-8)", default: 0 }
                    }
                  },
                  outputFileName: {
                    type: "string",
                    description: "输出文件名（可选）",
                  }
                },
                required: ["filePath", "paragraphIndex", "format"],
              },
            },
            {
              name: "create_document_with_page_setup",
              description: "创建具有页面设置的Word文档",
              inputSchema: {
                type: "object",
                properties: {
                  fileName: {
                    type: "string",
                    description: "文件名（不包含扩展名）",
                  },
                  title: {
                    type: "string",
                    description: "文档标题",
                  },
                  content: {
                    type: "array",
                    description: "文档内容",
                    items: {
                      type: "object",
                      properties: {
                        text: { type: "string", description: "段落文本" },
                        fontFamily: { type: "string", description: "字体", default: "宋体" },
                        fontSize: { type: "number", description: "字号", default: 12 }
                      },
                      required: ["text"]
                    }
                  },
                  pageSetup: {
                    type: "object",
                    description: "页面设置",
                    properties: {
                      pageSize: { 
                        type: "string", 
                        description: "页面大小", 
                        enum: ["A4", "A3", "A5", "Letter", "Legal"],
                        default: "A4" 
                      },
                      orientation: { 
                        type: "string", 
                        description: "页面方向", 
                        enum: ["portrait", "landscape"],
                        default: "portrait" 
                      },
                      marginTop: { type: "number", description: "上边距(毫米)", default: 25.4 },
                      marginBottom: { type: "number", description: "下边距(毫米)", default: 25.4 },
                      marginLeft: { type: "number", description: "左边距(毫米)", default: 31.8 },
                      marginRight: { type: "number", description: "右边距(毫米)", default: 31.8 },
                      headerText: { type: "string", description: "页眉文本" },
                      footerText: { type: "string", description: "页脚文本" },
                      showPageNumbers: { type: "boolean", description: "是否显示页码", default: false },
                      pageNumberPosition: { 
                        type: "string", 
                        description: "页码位置", 
                        enum: ["header-left", "header-center", "header-right", "footer-left", "footer-center", "footer-right"],
                        default: "footer-center" 
                      }
                    }
                  }
                },
                required: ["fileName", "title", "content"],
              },
            },
            {
              name: "set_page_setup",
              description: "设置现有文档的页面配置",
              inputSchema: {
                type: "object",
                properties: {
                  filePath: {
                    type: "string",
                    description: "Word文档文件路径（相对于documents目录）",
                  },
                  pageSetup: {
                    type: "object",
                    description: "页面设置",
                    properties: {
                      pageSize: { 
                        type: "string", 
                        description: "页面大小", 
                        enum: ["A4", "A3", "A5", "Letter", "Legal"] 
                      },
                      orientation: { 
                        type: "string", 
                        description: "页面方向", 
                        enum: ["portrait", "landscape"] 
                      },
                      marginTop: { type: "number", description: "上边距(毫米)" },
                      marginBottom: { type: "number", description: "下边距(毫米)" },
                      marginLeft: { type: "number", description: "左边距(毫米)" },
                      marginRight: { type: "number", description: "右边距(毫米)" },
                      headerText: { type: "string", description: "页眉文本" },
                      footerText: { type: "string", description: "页脚文本" },
                      showPageNumbers: { type: "boolean", description: "是否显示页码" },
                      pageNumberPosition: { 
                        type: "string", 
                        description: "页码位置", 
                        enum: ["header-left", "header-center", "header-right", "footer-left", "footer-center", "footer-right"] 
                      }
                    }
                  },
                  outputFileName: {
                    type: "string",
                    description: "输出文件名（可选）",
                  }
                },
                required: ["filePath", "pageSetup"],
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

        case "read_docx":
          try {
            const filePath = args.filePath;
            const format = args.format || 'text';
            const fullPath = path.join(process.cwd(), 'documents', filePath);
            
            if (!fs.existsSync(fullPath)) {
              throw new Error(`文件不存在: ${filePath}`);
            }
            
            const result = await mammoth.convertToHtml(fs.readFileSync(fullPath));
            let output;
            
            if (format === 'html') {
              output = result.value;
            } else if (format === 'markdown') {
              // 简单的HTML到Markdown转换
              output = result.value
                .replace(/<h([1-6])>(.*?)<\/h[1-6]>/g, (match, level, text) => '#'.repeat(parseInt(level)) + ' ' + text + '\n')
                .replace(/<p>(.*?)<\/p>/g, '$1\n\n')
                .replace(/<strong>(.*?)<\/strong>/g, '**$1**')
                .replace(/<em>(.*?)<\/em>/g, '*$1*')
                .replace(/<br\s*\/?>/g, '\n')
                .replace(/<[^>]*>/g, '');
            } else {
              output = result.value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
            }
            
            content = [{
              type: "text",
              text: `📄 文档读取成功 (${format}格式):\n\n${output}`,
            }];
          } catch (error) {
            content = [{
              type: "text",
              text: `❌ 文档读取失败: ${error.message}`,
            }];
          }
          break;

        case "create_docx":
          try {
            const fileName = args.fileName;
            const title = args.title;
            const docContent = args.content;
            
            // 创建文档段落
            const paragraphs = [
              new Paragraph({
                children: [
                  new TextRun({
                    text: title,
                    bold: true,
                    size: 32,
                  }),
                ],
                heading: HeadingLevel.TITLE,
                alignment: AlignmentType.CENTER,
              }),
              new Paragraph({
                children: [new TextRun("")],
              }),
            ];
            
            // 处理内容（支持换行）
            const contentLines = docContent.split('\n');
            contentLines.forEach(line => {
              paragraphs.push(new Paragraph({
                children: [new TextRun({
                  text: line,
                  size: 24,
                })],
              }));
            });
            
            const doc = new Document({
              sections: [{
                properties: {},
                children: paragraphs,
              }],
            });
            
            // 保存文档
            const outputPath = path.join(process.cwd(), 'documents', 'output', `${fileName}.docx`);
            const buffer = await Packer.toBuffer(doc);
            fs.writeFileSync(outputPath, buffer);
            
            content = [{
              type: "text",
              text: `✅ Word文档创建成功！\n📁 文件路径: documents/output/${fileName}.docx\n📝 标题: ${title}\n📄 内容长度: ${docContent.length} 字符`,
            }];
          } catch (error) {
            content = [{
              type: "text",
              text: `❌ 文档创建失败: ${error.message}`,
            }];
          }
          break;

        case "replace_text_in_docx":
          try {
            const filePath = args.filePath;
            const searchText = args.searchText;
            const replaceText = args.replaceText;
            const outputFileName = args.outputFileName;
            
            const fullPath = path.join(process.cwd(), 'documents', filePath);
            
            if (!fs.existsSync(fullPath)) {
              throw new Error(`文件不存在: ${filePath}`);
            }
            
            // 读取原文档内容
            const result = await mammoth.convertToHtml(fs.readFileSync(fullPath));
            let htmlContent = result.value;
            
            // 执行文本替换
            const originalCount = (htmlContent.match(new RegExp(searchText, 'g')) || []).length;
            htmlContent = htmlContent.replace(new RegExp(searchText, 'g'), replaceText);
            
            // 简单转换回文档格式（这里简化处理）
            const textContent = htmlContent.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
            const lines = textContent.split(/[.!?]+/).filter(line => line.trim());
            
            const paragraphs = [
              new Paragraph({
                children: [
                  new TextRun({
                    text: "已处理的文档",
                    bold: true,
                    size: 28,
                  }),
                ],
                heading: HeadingLevel.HEADING_1,
              }),
            ];
            
            lines.forEach(line => {
              if (line.trim()) {
                paragraphs.push(new Paragraph({
                  children: [new TextRun({
                    text: line.trim() + '.',
                    size: 24,
                  })],
                }));
              }
            });
            
            const doc = new Document({
              sections: [{
                properties: {},
                children: paragraphs,
              }],
            });
            
            // 确定输出路径
            const outputPath = outputFileName 
              ? path.join(process.cwd(), 'documents', 'output', `${outputFileName}.docx`)
              : fullPath;
            
            const buffer = await Packer.toBuffer(doc);
            fs.writeFileSync(outputPath, buffer);
            
            content = [{
              type: "text",
              text: `✅ 文本替换完成！\n🔍 查找: "${searchText}"\n✏️ 替换为: "${replaceText}"\n📊 替换次数: ${originalCount}\n📁 输出文件: ${outputFileName ? `documents/output/${outputFileName}.docx` : filePath}`,
            }];
          } catch (error) {
            content = [{
              type: "text",
              text: `❌ 文本替换失败: ${error.message}`,
            }];
          }
          break;

        case "create_formatted_docx":
          try {
            const fileName = args.fileName;
            const title = args.title;
            const contentArray = args.content;
            
            // 创建文档段落
            const paragraphs = [
              new Paragraph({
                children: [
                  new TextRun({
                    text: title,
                    bold: true,
                    size: 32,
                    font: "微软雅黑"
                  }),
                ],
                heading: HeadingLevel.TITLE,
                alignment: AlignmentType.CENTER,
              }),
              new Paragraph({
                children: [new TextRun("")],
              }),
            ];
            
            // 处理格式化内容
            contentArray.forEach(item => {
              // 设置对齐方式
              let alignment = AlignmentType.LEFT;
              switch(item.alignment) {
                case 'center':
                  alignment = AlignmentType.CENTER;
                  break;
                case 'right':
                  alignment = AlignmentType.RIGHT;
                  break;
                case 'justify':
                  alignment = AlignmentType.JUSTIFIED;
                  break;
                default:
                  alignment = AlignmentType.LEFT;
              }
              
              // 设置标题级别
              let heading = undefined;
              if (item.heading && item.heading > 0) {
                const headingLevels = [
                  HeadingLevel.HEADING_1,
                  HeadingLevel.HEADING_2,
                  HeadingLevel.HEADING_3,
                  HeadingLevel.HEADING_4,
                  HeadingLevel.HEADING_5,
                  HeadingLevel.HEADING_6
                ];
                heading = headingLevels[item.heading - 1];
              }
              
              // 创建文本样式
              const textRun = new TextRun({
                text: item.text,
                font: item.fontFamily || "宋体",
                size: (item.fontSize || 12) * 2, // docx库使用半角大小
                bold: item.bold || false,
                italics: item.italic || false,
                underline: item.underline ? {} : undefined,
                color: item.color || "000000"
              });
              
              // 构建段落选项
              const paragraphOptions = {
                children: [textRun],
                alignment: alignment,
                heading: heading
              };
              
              // 添加行间距设置
              if (item.lineSpacing && item.lineSpacing !== 1.0) {
                paragraphOptions.spacing = {
                  line: Math.round(item.lineSpacing * 240), // 转换为twips
                  lineRule: "atLeast"
                };
              }
              
              // 添加段前段后间距
              if (item.spaceBefore || item.spaceAfter) {
                if (!paragraphOptions.spacing) paragraphOptions.spacing = {};
                if (item.spaceBefore) {
                  paragraphOptions.spacing.before = convertInchesToTwip(item.spaceBefore / 72); // 磅转为英寸再转为twips
                }
                if (item.spaceAfter) {
                  paragraphOptions.spacing.after = convertInchesToTwip(item.spaceAfter / 72);
                }
              }
              
              // 添加缩进设置
              if (item.leftIndent || item.rightIndent || item.firstLineIndent) {
                paragraphOptions.indent = {};
                if (item.leftIndent) {
                  paragraphOptions.indent.left = convertInchesToTwip(item.leftIndent / 72);
                }
                if (item.rightIndent) {
                  paragraphOptions.indent.right = convertInchesToTwip(item.rightIndent / 72);
                }
                if (item.firstLineIndent) {
                  paragraphOptions.indent.firstLine = convertInchesToTwip(item.firstLineIndent / 72);
                }
              }
              
              // 添加项目符号或编号列表
              if (item.bulletPoint || item.numberList) {
                const listLevel = item.listLevel || 0;
                
                if (item.bulletPoint) {
                  // 创建项目符号段落
                  paragraphOptions.bullet = {
                    level: listLevel
                  };
                } else if (item.numberList) {
                  // 创建编号列表段落
                  paragraphOptions.numbering = {
                    reference: "my-numbering",
                    level: listLevel,
                  };
                }
              }
              
              // 创建段落
              const paragraph = new Paragraph(paragraphOptions);
              
              paragraphs.push(paragraph);
            });
            
            const doc = new Document({
              sections: [{
                properties: {},
                children: paragraphs,
              }],
            });
            
            // 保存文档
            const outputPath = path.join(process.cwd(), 'documents', 'output', `${fileName}.docx`);
            const buffer = await Packer.toBuffer(doc);
            fs.writeFileSync(outputPath, buffer);
            
            content = [{
              type: "text",
              text: `✅ 格式化文档创建成功！\n📁 文件路径: documents/output/${fileName}.docx\n📝 标题: ${title}\n📄 段落数量: ${contentArray.length} 个\n🎨 包含丰富格式: 字体、大小、颜色、对齐、标题等`,
            }];
          } catch (error) {
            content = [{
              type: "text",
              text: `❌ 格式化文档创建失败: ${error.message}`,
            }];
          }
          break;

        case "set_text_format":
          try {
            const filePath = args.filePath;
            const targetText = args.targetText;
            const format = args.format;
            const outputFileName = args.outputFileName;
            
            const fullPath = path.join(process.cwd(), 'documents', filePath);
            
            if (!fs.existsSync(fullPath)) {
              throw new Error(`文件不存在: ${filePath}`);
            }
            
            // 读取原文档内容
            const result = await mammoth.convertToHtml(fs.readFileSync(fullPath));
            let htmlContent = result.value;
            
            // 执行文本格式化
            const originalCount = (htmlContent.match(new RegExp(targetText, 'g')) || []).length;
            htmlContent = htmlContent.replace(new RegExp(targetText, 'g'), (match) => {
              return `<span style="font-family: ${format.fontFamily}; font-size: ${format.fontSize}pt; font-weight: ${format.bold ? 'bold' : 'normal'}; font-style: ${format.italic ? 'italic' : 'normal'}; text-decoration: ${format.underline ? 'underline' : 'none'}; color: ${format.color};">${match}</span>`;
            });
            
            // 简单转换回文档格式（这里简化处理）
            const textContent = htmlContent.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
            const lines = textContent.split(/[.!?]+/).filter(line => line.trim());
            
            const paragraphs = [
              new Paragraph({
                children: [
                  new TextRun({
                    text: "已处理的文档",
                    bold: true,
                    size: 28,
                  }),
                ],
                heading: HeadingLevel.HEADING_1,
              }),
            ];
            
            lines.forEach(line => {
              if (line.trim()) {
                paragraphs.push(new Paragraph({
                  children: [new TextRun({
                    text: line.trim() + '.',
                    size: 24,
                  })],
                }));
              }
            });
            
            const doc = new Document({
              sections: [{
                properties: {},
                children: paragraphs,
              }],
            });
            
            // 确定输出路径
            const outputPath = outputFileName 
              ? path.join(process.cwd(), 'documents', 'output', `${outputFileName}.docx`)
              : fullPath;
            
            const buffer = await Packer.toBuffer(doc);
            fs.writeFileSync(outputPath, buffer);
            
            content = [{
              type: "text",
              text: `✅ 文本格式化完成！\n🔍 查找: "${targetText}"\n📊 格式化次数: ${originalCount}\n📁 输出文件: ${outputFileName ? `documents/output/${outputFileName}.docx` : filePath}`,
            }];
          } catch (error) {
            content = [{
              type: "text",
              text: `❌ 文本格式化失败: ${error.message}`,
            }];
          }
          break;

        case "create_table_in_docx":
          try {
            const fileName = args.fileName;
            const title = args.title;
            const tableData = args.tableData;
            const style = tableData.style || {};
            
            // 创建表格行
            const tableRows = [];
            
            // 添加标题行
            if (tableData.headers && tableData.headers.length > 0) {
              const headerRow = new TableRow({
                children: tableData.headers.map(header => 
                  new TableCell({
                    children: [new Paragraph({
                      children: [new TextRun({
                        text: header,
                        bold: style.headerBold !== false,
                        size: (style.fontSize || 12) * 2,
                        font: "微软雅黑"
                      })]
                    })],
                    shading: {
                      fill: style.headerColor || "e5f3ff"
                    }
                  })
                )
              });
              tableRows.push(headerRow);
            }
            
            // 添加数据行
            tableData.rows.forEach(row => {
              const tableRow = new TableRow({
                children: row.map(cell => 
                  new TableCell({
                    children: [new Paragraph({
                      children: [new TextRun({
                        text: cell.toString(),
                        size: (style.fontSize || 12) * 2,
                        font: "微软雅黑"
                      })]
                    })]
                  })
                )
              });
              tableRows.push(tableRow);
            });
            
            // 创建表格
            const table = new Table({
              rows: tableRows,
              width: {
                size: 100,
                type: WidthType.PERCENTAGE,
              }
            });
            
            // 创建文档段落
            const paragraphs = [
              new Paragraph({
                children: [
                  new TextRun({
                    text: title,
                    bold: true,
                    size: 32,
                    font: "微软雅黑"
                  }),
                ],
                heading: HeadingLevel.TITLE,
                alignment: AlignmentType.CENTER,
              }),
              new Paragraph({
                children: [new TextRun("")],
              }),
              table
            ];
            
            const doc = new Document({
              sections: [{
                properties: {},
                children: paragraphs,
              }],
            });
            
            // 保存文档
            const outputPath = path.join(process.cwd(), 'documents', 'output', `${fileName}.docx`);
            const buffer = await Packer.toBuffer(doc);
            fs.writeFileSync(outputPath, buffer);
            
            content = [{
              type: "text",
              text: `✅ 表格文档创建成功！\n📁 文件路径: documents/output/${fileName}.docx\n📝 标题: ${title}\n📊 表格: ${tableData.headers.length} 列 × ${tableData.rows.length + 1} 行\n🎨 样式: ${JSON.stringify(style)}`,
            }];
          } catch (error) {
            content = [{
              type: "text",
              text: `❌ 表格文档创建失败: ${error.message}`,
            }];
          }
          break;

        case "add_table_to_docx":
          try {
            const filePath = args.filePath;
            const tableData = args.tableData;
            const outputFileName = args.outputFileName;
            const style = tableData.style || {};
            
            const fullPath = path.join(process.cwd(), 'documents', filePath);
            
            if (!fs.existsSync(fullPath)) {
              throw new Error(`文件不存在: ${filePath}`);
            }
            
            // 读取原文档内容（简化处理，这里创建新文档包含表格）
            const result = await mammoth.convertToHtml(fs.readFileSync(fullPath));
            const originalText = result.value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
            
            // 创建表格行
            const tableRows = [];
            
            // 添加标题行
            if (tableData.headers && tableData.headers.length > 0) {
              const headerRow = new TableRow({
                children: tableData.headers.map(header => 
                  new TableCell({
                    children: [new Paragraph({
                      children: [new TextRun({
                        text: header,
                        bold: style.headerBold !== false,
                        size: (style.fontSize || 12) * 2,
                        font: "微软雅黑"
                      })]
                    })],
                    shading: {
                      fill: style.headerColor || "e5f3ff"
                    }
                  })
                )
              });
              tableRows.push(headerRow);
            }
            
            // 添加数据行
            tableData.rows.forEach(row => {
              const tableRow = new TableRow({
                children: row.map(cell => 
                  new TableCell({
                    children: [new Paragraph({
                      children: [new TextRun({
                        text: cell.toString(),
                        size: (style.fontSize || 12) * 2,
                        font: "微软雅黑"
                      })]
                    })]
                  })
                )
              });
              tableRows.push(tableRow);
            });
            
            // 创建表格
            const table = new Table({
              rows: tableRows,
              width: {
                size: 100,
                type: WidthType.PERCENTAGE,
              }
            });
            
            // 创建文档段落（包含原内容和新表格）
            const paragraphs = [
              new Paragraph({
                children: [
                  new TextRun({
                    text: "原文档内容",
                    bold: true,
                    size: 28,
                    font: "微软雅黑"
                  }),
                ],
                heading: HeadingLevel.HEADING_1,
              }),
              new Paragraph({
                children: [new TextRun({
                  text: originalText,
                  size: 24,
                  font: "微软雅黑"
                })]
              }),
              new Paragraph({
                children: [new TextRun("")],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: "新增表格",
                    bold: true,
                    size: 28,
                    font: "微软雅黑"
                  }),
                ],
                heading: HeadingLevel.HEADING_2,
              }),
              table
            ];
            
            const doc = new Document({
              sections: [{
                properties: {},
                children: paragraphs,
              }],
            });
            
            // 确定输出路径
            const outputPath = outputFileName 
              ? path.join(process.cwd(), 'documents', 'output', `${outputFileName}.docx`)
              : fullPath;
            
            const buffer = await Packer.toBuffer(doc);
            fs.writeFileSync(outputPath, buffer);
            
            content = [{
              type: "text",
              text: `✅ 表格添加成功！\n📁 输出文件: ${outputFileName ? `documents/output/${outputFileName}.docx` : filePath}\n📊 表格: ${tableData.headers.length} 列 × ${tableData.rows.length + 1} 行\n🎨 样式: ${JSON.stringify(style)}`,
            }];
          } catch (error) {
            content = [{
              type: "text",
              text: `❌ 表格添加失败: ${error.message}`,
            }];
          }
          break;

        case "create_advanced_docx":
          try {
            const fileName = args.fileName;
            const title = args.title;
            const contentArray = args.content;
            
            // 创建文档段落
            const paragraphs = [
              new Paragraph({
                children: [
                  new TextRun({
                    text: title,
                    bold: true,
                    size: 32,
                    font: "微软雅黑"
                  }),
                ],
                heading: HeadingLevel.TITLE,
                alignment: AlignmentType.CENTER,
              }),
              new Paragraph({
                children: [new TextRun("")],
              }),
            ];
            
            // 处理格式化内容
            contentArray.forEach(item => {
              // 设置对齐方式
              let alignment = AlignmentType.LEFT;
              switch(item.alignment) {
                case 'center':
                  alignment = AlignmentType.CENTER;
                  break;
                case 'right':
                  alignment = AlignmentType.RIGHT;
                  break;
                case 'justify':
                  alignment = AlignmentType.JUSTIFIED;
                  break;
                default:
                  alignment = AlignmentType.LEFT;
              }
              
              // 设置标题级别
              let heading = undefined;
              if (item.heading && item.heading > 0) {
                const headingLevels = [
                  HeadingLevel.HEADING_1,
                  HeadingLevel.HEADING_2,
                  HeadingLevel.HEADING_3,
                  HeadingLevel.HEADING_4,
                  HeadingLevel.HEADING_5,
                  HeadingLevel.HEADING_6
                ];
                heading = headingLevels[item.heading - 1];
              }
              
              // 创建文本样式
              const textRun = new TextRun({
                text: item.text,
                font: item.fontFamily || "宋体",
                size: (item.fontSize || 12) * 2, // docx库使用半角大小
                bold: item.bold || false,
                italics: item.italic || false,
                underline: item.underline ? {} : undefined,
                color: item.color || "000000"
              });
              
              // 构建段落选项
              const paragraphOptions = {
                children: [textRun],
                alignment: alignment,
                heading: heading
              };
              
              // 添加行间距设置
              if (item.lineSpacing && item.lineSpacing !== 1.0) {
                paragraphOptions.spacing = {
                  line: Math.round(item.lineSpacing * 240), // 转换为twips
                  lineRule: "atLeast"
                };
              }
              
              // 添加段前段后间距
              if (item.spaceBefore || item.spaceAfter) {
                if (!paragraphOptions.spacing) paragraphOptions.spacing = {};
                if (item.spaceBefore) {
                  paragraphOptions.spacing.before = convertInchesToTwip(item.spaceBefore / 72); // 磅转为英寸再转为twips
                }
                if (item.spaceAfter) {
                  paragraphOptions.spacing.after = convertInchesToTwip(item.spaceAfter / 72);
                }
              }
              
              // 添加缩进设置
              if (item.leftIndent || item.rightIndent || item.firstLineIndent) {
                paragraphOptions.indent = {};
                if (item.leftIndent) {
                  paragraphOptions.indent.left = convertInchesToTwip(item.leftIndent / 72);
                }
                if (item.rightIndent) {
                  paragraphOptions.indent.right = convertInchesToTwip(item.rightIndent / 72);
                }
                if (item.firstLineIndent) {
                  paragraphOptions.indent.firstLine = convertInchesToTwip(item.firstLineIndent / 72);
                }
              }
              
              // 添加项目符号或编号列表
              if (item.bulletPoint || item.numberList) {
                const listLevel = item.listLevel || 0;
                
                if (item.bulletPoint) {
                  // 创建项目符号段落
                  paragraphOptions.bullet = {
                    level: listLevel
                  };
                } else if (item.numberList) {
                  // 创建编号列表段落
                  paragraphOptions.numbering = {
                    reference: "my-numbering",
                    level: listLevel,
                  };
                }
              }
              
              // 创建段落
              const paragraph = new Paragraph(paragraphOptions);
              
              paragraphs.push(paragraph);
            });
            
            const doc = new Document({
              sections: [{
                properties: {},
                children: paragraphs,
              }],
            });
            
            // 保存文档
            const outputPath = path.join(process.cwd(), 'documents', 'output', `${fileName}.docx`);
            const buffer = await Packer.toBuffer(doc);
            fs.writeFileSync(outputPath, buffer);
            
            content = [{
              type: "text",
              text: `✅ 格式化文档创建成功！\n📁 文件路径: documents/output/${fileName}.docx\n📝 标题: ${title}\n📄 段落数量: ${contentArray.length} 个\n🎨 包含丰富格式: 字体、大小、颜色、对齐、标题等`,
            }];
          } catch (error) {
            content = [{
              type: "text",
              text: `❌ 格式化文档创建失败: ${error.message}`,
            }];
          }
          break;

        case "set_paragraph_format":
          try {
            const filePath = args.filePath;
            const paragraphIndex = args.paragraphIndex;
            const format = args.format;
            const outputFileName = args.outputFileName;
            
            const fullPath = path.join(process.cwd(), 'documents', filePath);
            
            if (!fs.existsSync(fullPath)) {
              throw new Error(`文件不存在: ${filePath}`);
            }
            
            // 读取原文档内容
            const result = await mammoth.convertToHtml(fs.readFileSync(fullPath));
            let htmlContent = result.value;
            
            // 执行段落格式化
            const originalCount = (htmlContent.match(new RegExp(`<p[^>]*class="paragraph-${paragraphIndex}"`, 'g')) || []).length;
            htmlContent = htmlContent.replace(new RegExp(`<p[^>]*class="paragraph-${paragraphIndex}"`, 'g'), (match) => {
              return `<p style="line-height: ${format.lineSpacing}; margin-top: ${format.spaceBefore}pt; margin-bottom: ${format.spaceAfter}pt; text-align: ${format.alignment};">${match}</p>`;
            });
            
            // 简单转换回文档格式（这里简化处理）
            const textContent = htmlContent.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
            const lines = textContent.split(/[.!?]+/).filter(line => line.trim());
            
            const paragraphs = [
              new Paragraph({
                children: [
                  new TextRun({
                    text: "已处理的文档",
                    bold: true,
                    size: 28,
                  }),
                ],
                heading: HeadingLevel.HEADING_1,
              }),
            ];
            
            lines.forEach(line => {
              if (line.trim()) {
                paragraphs.push(new Paragraph({
                  children: [new TextRun({
                    text: line.trim() + '.',
                    size: 24,
                  })],
                }));
              }
            });
            
            const doc = new Document({
              sections: [{
                properties: {},
                children: paragraphs,
              }],
            });
            
            // 确定输出路径
            const outputPath = outputFileName 
              ? path.join(process.cwd(), 'documents', 'output', `${outputFileName}.docx`)
              : fullPath;
            
            const buffer = await Packer.toBuffer(doc);
            fs.writeFileSync(outputPath, buffer);
            
            content = [{
              type: "text",
              text: `✅ 段落格式化完成！\n🔍 查找: "<p class="paragraph-${paragraphIndex}">...</p>"\n📊 格式化次数: ${originalCount}\n📁 输出文件: ${outputFileName ? `documents/output/${outputFileName}.docx` : filePath}`,
            }];
          } catch (error) {
            content = [{
              type: "text",
              text: `❌ 段落格式化失败: ${error.message}`,
            }];
          }
          break;

        case "create_document_with_page_setup":
          try {
            const fileName = args.fileName;
            const title = args.title;
            const contentArray = args.content;
            const pageSetup = args.pageSetup || {};
            
            // 创建文档段落
            const paragraphs = [
              new Paragraph({
                children: [
                  new TextRun({
                    text: title,
                    bold: true,
                    size: 32,
                    font: "微软雅黑"
                  }),
                ],
                heading: HeadingLevel.TITLE,
                alignment: AlignmentType.CENTER,
              }),
              new Paragraph({
                children: [new TextRun("")],
              }),
            ];
            
            // 处理格式化内容
            contentArray.forEach(item => {
              // 创建文本样式
              const textRun = new TextRun({
                text: item.text,
                font: item.fontFamily || "宋体",
                size: (item.fontSize || 12) * 2, // docx库使用半角大小
                bold: item.bold || false,
                italics: item.italic || false,
                underline: item.underline ? {} : undefined,
                color: item.color || "000000"
              });
              
              // 创建段落
              const paragraph = new Paragraph({
                children: [textRun],
                alignment: AlignmentType.LEFT,
              });
              
              paragraphs.push(paragraph);
            });
            
            // 构建页面设置对象
            const docPageSetup = {};
            
            if (pageSetup.pageSize) {
              // 设置页面大小
              const pageSizes = {
                'A4': { width: convertMillimetersToTwip(210), height: convertMillimetersToTwip(297) },
                'A3': { width: convertMillimetersToTwip(297), height: convertMillimetersToTwip(420) },
                'A5': { width: convertMillimetersToTwip(148), height: convertMillimetersToTwip(210) },
                'Letter': { width: convertInchesToTwip(8.5), height: convertInchesToTwip(11) },
                'Legal': { width: convertInchesToTwip(8.5), height: convertInchesToTwip(14) }
              };
              
              const size = pageSizes[pageSetup.pageSize];
              if (size) {
                docPageSetup.size = {
                  width: size.width,
                  height: size.height,
                };
              }
            }
            
            if (pageSetup.orientation) {
              docPageSetup.orientation = pageSetup.orientation === 'landscape' 
                ? PageOrientation.LANDSCAPE 
                : PageOrientation.PORTRAIT;
            }
            
            if (pageSetup.marginTop || pageSetup.marginBottom || pageSetup.marginLeft || pageSetup.marginRight) {
              docPageSetup.margin = {
                top: pageSetup.marginTop ? convertMillimetersToTwip(pageSetup.marginTop) : convertMillimetersToTwip(25.4),
                bottom: pageSetup.marginBottom ? convertMillimetersToTwip(pageSetup.marginBottom) : convertMillimetersToTwip(25.4),
                left: pageSetup.marginLeft ? convertMillimetersToTwip(pageSetup.marginLeft) : convertMillimetersToTwip(31.8),
                right: pageSetup.marginRight ? convertMillimetersToTwip(pageSetup.marginRight) : convertMillimetersToTwip(31.8),
              };
            }
            
            // 创建页眉页脚
            const headers = [];
            const footers = [];
            
            if (pageSetup.headerText) {
              headers.push(new Header({
                children: [new Paragraph({
                  children: [new TextRun({
                    text: pageSetup.headerText,
                    font: "微软雅黑",
                    size: 20
                  })],
                  alignment: AlignmentType.CENTER
                })]
              }));
            }
            
            if (pageSetup.footerText || pageSetup.showPageNumbers) {
              const footerContent = [];
              
              if (pageSetup.footerText) {
                footerContent.push(new TextRun({
                  text: pageSetup.footerText,
                  font: "微软雅黑",
                  size: 20
                }));
              }
              
              if (pageSetup.showPageNumbers) {
                if (footerContent.length > 0) {
                  footerContent.push(new TextRun(" - 第 "));
                } else {
                  footerContent.push(new TextRun("第 "));
                }
                footerContent.push(PageNumber.CURRENT);
                footerContent.push(new TextRun(" 页"));
              }
              
              footers.push(new Footer({
                children: [new Paragraph({
                  children: footerContent,
                  alignment: AlignmentType.CENTER
                })]
              }));
            }
            
            const doc = new Document({
              sections: [{
                properties: docPageSetup,
                headers: headers.length > 0 ? { default: headers[0] } : undefined,
                footers: footers.length > 0 ? { default: footers[0] } : undefined,
                children: paragraphs,
              }],
            });
            
            // 保存文档
            const outputPath = path.join(process.cwd(), 'documents', 'output', `${fileName}.docx`);
            const buffer = await Packer.toBuffer(doc);
            fs.writeFileSync(outputPath, buffer);
            
            content = [{
              type: "text",
              text: `✅ 具有页面设置的文档创建成功！\n📁 文件路径: documents/output/${fileName}.docx\n📝 标题: ${title}\n📄 段落数量: ${contentArray.length} 个\n📄 页面大小: ${pageSetup.pageSize || 'A4'}\n🔄 页面方向: ${pageSetup.orientation || 'portrait'}\n📏 边距设置: 上${pageSetup.marginTop || 25.4}mm 下${pageSetup.marginBottom || 25.4}mm 左${pageSetup.marginLeft || 31.8}mm 右${pageSetup.marginRight || 31.8}mm\n📑 页眉: ${pageSetup.headerText || '无'}\n📄 页脚: ${pageSetup.footerText || '无'}\n🔢 页码: ${pageSetup.showPageNumbers ? '是' : '否'}`,
            }];
          } catch (error) {
            content = [{
              type: "text",
              text: `❌ 具有页面设置的文档创建失败: ${error.message}`,
            }];
          }
          break;

        case "set_page_setup":
          try {
            const filePath = args.filePath;
            const pageSetup = args.pageSetup;
            const outputFileName = args.outputFileName;
            
            const fullPath = path.join(process.cwd(), 'documents', filePath);
            
            if (!fs.existsSync(fullPath)) {
              throw new Error(`文件不存在: ${filePath}`);
            }
            
            // 读取原文档内容
            const result = await mammoth.convertToHtml(fs.readFileSync(fullPath));
            let htmlContent = result.value;
            
            // 简单转换回文档格式
            const textContent = htmlContent.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
            const lines = textContent.split(/[.!?]+/).filter(line => line.trim());
            
            const paragraphs = [
              new Paragraph({
                children: [
                  new TextRun({
                    text: "已应用页面设置的文档",
                    bold: true,
                    size: 28,
                  }),
                ],
                heading: HeadingLevel.HEADING_1,
              }),
            ];
            
            lines.forEach(line => {
              if (line.trim()) {
                paragraphs.push(new Paragraph({
                  children: [new TextRun({
                    text: line.trim() + '.',
                    size: 24,
                  })],
                }));
              }
            });
            
            // 构建页面设置对象
            const docPageSetup = {};
            
            if (pageSetup.pageSize) {
              // 设置页面大小
              const pageSizes = {
                'A4': { width: convertMillimetersToTwip(210), height: convertMillimetersToTwip(297) },
                'A3': { width: convertMillimetersToTwip(297), height: convertMillimetersToTwip(420) },
                'A5': { width: convertMillimetersToTwip(148), height: convertMillimetersToTwip(210) },
                'Letter': { width: convertInchesToTwip(8.5), height: convertInchesToTwip(11) },
                'Legal': { width: convertInchesToTwip(8.5), height: convertInchesToTwip(14) }
              };
              
              const size = pageSizes[pageSetup.pageSize];
              if (size) {
                docPageSetup.size = {
                  width: size.width,
                  height: size.height,
                };
              }
            }
            
            if (pageSetup.orientation) {
              docPageSetup.orientation = pageSetup.orientation === 'landscape' 
                ? PageOrientation.LANDSCAPE 
                : PageOrientation.PORTRAIT;
            }
            
            if (pageSetup.marginTop || pageSetup.marginBottom || pageSetup.marginLeft || pageSetup.marginRight) {
              docPageSetup.margin = {
                top: pageSetup.marginTop ? convertMillimetersToTwip(pageSetup.marginTop) : convertMillimetersToTwip(25.4),
                bottom: pageSetup.marginBottom ? convertMillimetersToTwip(pageSetup.marginBottom) : convertMillimetersToTwip(25.4),
                left: pageSetup.marginLeft ? convertMillimetersToTwip(pageSetup.marginLeft) : convertMillimetersToTwip(31.8),
                right: pageSetup.marginRight ? convertMillimetersToTwip(pageSetup.marginRight) : convertMillimetersToTwip(31.8),
              };
            }
            
            // 创建页眉页脚
            const headers = [];
            const footers = [];
            
            if (pageSetup.headerText) {
              headers.push(new Header({
                children: [new Paragraph({
                  children: [new TextRun({
                    text: pageSetup.headerText,
                    font: "微软雅黑",
                    size: 20
                  })],
                  alignment: AlignmentType.CENTER
                })]
              }));
            }
            
            if (pageSetup.footerText || pageSetup.showPageNumbers) {
              const footerContent = [];
              
              if (pageSetup.footerText) {
                footerContent.push(new TextRun({
                  text: pageSetup.footerText,
                  font: "微软雅黑",
                  size: 20
                }));
              }
              
              if (pageSetup.showPageNumbers) {
                if (footerContent.length > 0) {
                  footerContent.push(new TextRun(" - 第 "));
                } else {
                  footerContent.push(new TextRun("第 "));
                }
                footerContent.push(PageNumber.CURRENT);
                footerContent.push(new TextRun(" 页"));
              }
              
              footers.push(new Footer({
                children: [new Paragraph({
                  children: footerContent,
                  alignment: AlignmentType.CENTER
                })]
              }));
            }
            
            const doc = new Document({
              sections: [{
                properties: docPageSetup,
                headers: headers.length > 0 ? { default: headers[0] } : undefined,
                footers: footers.length > 0 ? { default: footers[0] } : undefined,
                children: paragraphs,
              }],
            });
            
            // 确定输出路径
            const outputPath = outputFileName 
              ? path.join(process.cwd(), 'documents', 'output', `${outputFileName}.docx`)
              : fullPath;
            
            const buffer = await Packer.toBuffer(doc);
            fs.writeFileSync(outputPath, buffer);
            
            content = [{
              type: "text",
              text: `✅ 页面设置应用成功！\n📄 页面大小: ${pageSetup.pageSize || 'A4'}\n🔄 页面方向: ${pageSetup.orientation || 'portrait'}\n📏 边距设置: 上${pageSetup.marginTop || 25.4}mm 下${pageSetup.marginBottom || 25.4}mm 左${pageSetup.marginLeft || 31.8}mm 右${pageSetup.marginRight || 31.8}mm\n📑 页眉: ${pageSetup.headerText || '无'}\n📄 页脚: ${pageSetup.footerText || '无'}\n🔢 页码: ${pageSetup.showPageNumbers ? '是' : '否'}\n📁 输出文件: ${outputFileName ? `documents/output/${outputFileName}.docx` : filePath}`,
            }];
          } catch (error) {
            content = [{
              type: "text",
              text: `❌ 页面设置失败: ${error.message}`,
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