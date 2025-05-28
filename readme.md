# MCP工具

一个使用HTTP SSE（Server-Sent Events）连接的MCP（Model Context Protocol）服务器实现。

## 🚀 特性

- ✅ 完整的MCP协议支持
- 🔄 实时SSE连接
- 🛠️ 内置15个实用工具（回显、时间、计算器、天气查询、Word文档处理）
- 📄 Word文档操作（创建、读取、文本替换、格式化）
- 🎨 丰富的字体格式控制（字体、大小、颜色、对齐、标题级别）
- 📊 完整的表格功能（创建表格、添加到文档、样式控制）
- 📐 高级段落格式（行间距、缩进、项目符号、编号列表）
- 📄 页面设置功能（页面大小、方向、边距、页眉页脚、页码）
- 🌐 RESTful API接口
- 📊 健康检查端点
- 🔧 易于扩展的架构
- 🌤️ 支持真实天气API和模拟数据
- 🖥️ 美观的Web界面，支持动态添加段落

## 📦 安装

```bash
# 克隆项目
git clone <your-repo-url>
cd mcp-sse-server

# 安装依赖
npm install
```

## 🏃‍♂️ 运行

### 启动服务器
```bash
# 生产模式
npm start

# 开发模式（自动重启）
npm run dev
```

服务器将在 `http://localhost:3000` 启动。

### 运行测试
```bash
npm test
```

## 📡 API端点

### 基础信息
- `GET /` - 服务器信息
- `GET /health` - 健康检查

### MCP协议
- `POST /mcp` - MCP消息处理
- `GET /sse` - SSE连接端点

## 🛠️ 内置工具

### 1. echo - 回显工具
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "echo",
    "arguments": {
      "text": "你好世界"
    }
  }
}
```

### 2. get_current_time - 获取当前时间
```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "get_current_time",
    "arguments": {}
  }
}
```

### 3. calculate - 数学计算
```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "method": "tools/call",
  "params": {
    "name": "calculate",
    "arguments": {
      "expression": "2 + 3 * 4"
    }
  }
}
```

### 4. get_weather - 天气查询
```json
{
  "jsonrpc": "2.0",
  "id": 4,
  "method": "tools/call",
  "params": {
    "name": "get_weather",
    "arguments": {
      "city": "北京",
      "units": "metric"
    }
  }
}
```

### 5. create_docx - 创建Word文档
```json
{
  "jsonrpc": "2.0",
  "id": 5,
  "method": "tools/call",
  "params": {
    "name": "create_docx",
    "arguments": {
      "fileName": "我的文档",
      "title": "文档标题",
      "content": "第一段内容。\n\n第二段内容。"
    }
  }
}
```

### 6. read_docx - 读取Word文档
```json
{
  "jsonrpc": "2.0",
  "id": 6,
  "method": "tools/call",
  "params": {
    "name": "read_docx",
    "arguments": {
      "filePath": "output/我的文档.docx",
      "format": "text"
    }
  }
}
```

### 7. replace_text_in_docx - 替换文档文本
```json
{
  "jsonrpc": "2.0",
  "id": 7,
  "method": "tools/call",
  "params": {
    "name": "replace_text_in_docx",
    "arguments": {
      "filePath": "output/我的文档.docx",
      "searchText": "第一段",
      "replaceText": "第一章",
      "outputFileName": "修改后的文档"
    }
  }
}
```

### 8. create_formatted_docx - 创建格式化Word文档
```json
{
  "jsonrpc": "2.0",
  "id": 8,
  "method": "tools/call",
  "params": {
    "name": "create_formatted_docx",
    "arguments": {
      "fileName": "格式化文档",
      "title": "字体格式演示",
      "content": [
        {
          "text": "第一章 标题",
          "fontFamily": "微软雅黑",
          "fontSize": 18,
          "bold": true,
          "italic": false,
          "underline": false,
          "color": "2563eb",
          "alignment": "center",
          "heading": 1
        },
        {
          "text": "这是正文段落，展示不同的字体样式和格式。",
          "fontFamily": "宋体",
          "fontSize": 12,
          "bold": false,
          "italic": true,
          "underline": true,
          "color": "374151",
          "alignment": "left",
          "heading": 0
        }
      ]
    }
  }
}
```

### 9. set_text_format - 设置文档文本格式
```json
{
  "jsonrpc": "2.0",
  "id": 9,
  "method": "tools/call",
  "params": {
    "name": "set_text_format",
    "arguments": {
      "filePath": "output/我的文档.docx",
      "targetText": "标题文字",
      "format": {
        "fontFamily": "微软雅黑",
        "fontSize": 16,
        "bold": true,
        "italic": false,
        "underline": true,
        "color": "dc2626"
      },
      "outputFileName": "格式化后文档"
    }
  }
}
```

### 10. create_table_in_docx - 创建表格文档
```json
{
  "jsonrpc": "2.0",
  "id": 10,
  "method": "tools/call",
  "params": {
    "name": "create_table_in_docx",
    "arguments": {
      "fileName": "员工信息表",
      "title": "公司员工基本信息统计",
      "tableData": {
        "headers": ["姓名", "年龄", "职位", "部门"],
        "rows": [
          ["张三", "25", "前端工程师", "技术部"],
          ["李四", "30", "产品经理", "产品部"],
          ["王五", "28", "UI设计师", "设计部"]
        ],
        "style": {
          "headerBold": true,
          "headerColor": "e5f3ff",
          "fontSize": 11,
          "alignment": "center",
          "borderStyle": "single"
        }
      }
    }
  }
}
```

### 11. add_table_to_docx - 向文档添加表格
```json
{
  "jsonrpc": "2.0",
  "id": 11,
  "method": "tools/call",
  "params": {
    "name": "add_table_to_docx",
    "arguments": {
      "filePath": "output/我的文档.docx",
      "tableData": {
        "headers": ["项目", "状态", "完成度"],
        "rows": [
          ["字体控制", "✅ 完成", "100%"],
          ["表格功能", "✅ 完成", "100%"],
          ["图片插入", "🚧 开发中", "0%"]
        ],
        "style": {
          "headerBold": true,
          "headerColor": "fff2cc",
          "fontSize": 10
        }
      },
      "outputFileName": "带表格的文档"
    }
  }
}
```

### 12. create_advanced_docx - 创建高级段落格式文档
```json
{
  "jsonrpc": "2.0",
  "id": 12,
  "method": "tools/call",
  "params": {
    "name": "create_advanced_docx",
    "arguments": {
      "fileName": "高级格式文档",
      "title": "段落格式功能演示",
      "content": [
        {
          "text": "第一章 标题演示",
          "fontFamily": "微软雅黑",
          "fontSize": 18,
          "bold": true,
          "color": "2563eb",
          "alignment": "center",
          "heading": 1,
          "lineSpacing": 1.5,
          "spaceBefore": 0,
          "spaceAfter": 12
        },
        {
          "text": "这是一个展示缩进功能的段落，设置了左缩进36磅，右缩进18磅，首行缩进24磅。",
          "fontFamily": "楷体",
          "fontSize": 13,
          "leftIndent": 36,
          "rightIndent": 18,
          "firstLineIndent": 24,
          "lineSpacing": 1.2,
          "spaceAfter": 6
        },
        {
          "text": "项目符号列表项",
          "fontSize": 12,
          "bulletPoint": true,
          "listLevel": 0,
          "spaceAfter": 3
        },
        {
          "text": "编号列表项",
          "fontSize": 12,
          "numberList": true,
          "listLevel": 0,
          "spaceAfter": 3
        }
      ]
    }
  }
}
```

### 13. set_paragraph_format - 设置段落格式
```json
{
  "jsonrpc": "2.0",
  "id": 13,
  "method": "tools/call",
  "params": {
    "name": "set_paragraph_format",
    "arguments": {
      "filePath": "output/我的文档.docx",
      "paragraphIndex": 0,
      "format": {
        "lineSpacing": 1.5,
        "spaceBefore": 6,
        "spaceAfter": 12,
        "leftIndent": 36,
        "rightIndent": 18,
        "firstLineIndent": 24,
        "alignment": "justify",
        "bulletPoint": true,
        "listLevel": 0
      },
      "outputFileName": "格式化后的文档"
    }
  }
}
```

### 14. create_document_with_page_setup - 创建具有页面设置的文档
```json
{
  "jsonrpc": "2.0",
  "id": 14,
  "method": "tools/call",
  "params": {
    "name": "create_document_with_page_setup",
    "arguments": {
      "fileName": "页面设置文档",
      "title": "页面设置演示",
      "content": [
        {
          "text": "第一章 引言",
          "fontFamily": "微软雅黑",
          "fontSize": 14
        },
        {
          "text": "这是演示页面设置功能的文档内容。",
          "fontFamily": "宋体",
          "fontSize": 12
        }
      ],
      "pageSetup": {
        "pageSize": "A4",
        "orientation": "portrait",
        "marginTop": 30,
        "marginBottom": 30,
        "marginLeft": 35,
        "marginRight": 35,
        "headerText": "机密文档",
        "footerText": "© 2024 公司名称",
        "showPageNumbers": true,
        "pageNumberPosition": "footer-center"
      }
    }
  }
}
```

### 15. set_page_setup - 设置现有文档的页面配置
```json
{
  "jsonrpc": "2.0",
  "id": 15,
  "method": "tools/call",
  "params": {
    "name": "set_page_setup",
    "arguments": {
      "filePath": "output/我的文档.docx",
      "pageSetup": {
        "pageSize": "A3",
        "orientation": "landscape",
        "marginTop": 25,
        "marginBottom": 25,
        "marginLeft": 30,
        "marginRight": 30,
        "headerText": "页眉内容",
        "footerText": "页脚内容",
        "showPageNumbers": true,
        "pageNumberPosition": "footer-right"
      },
      "outputFileName": "页面设置后的文档"
    }
  }
}
```

## 🔌 SSE连接

连接到SSE端点以接收实时消息：

```javascript
const eventSource = new EventSource('http://localhost:3000/sse');

eventSource.onmessage = (event) => {
  const data = JSON.parse(event.data);
  console.log('收到消息:', data);
};
```

## 📝 使用示例

### Node.js客户端
```javascript
import fetch from 'node-fetch';

// 调用MCP工具
const response = await fetch('http://localhost:3000/mcp', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'echo',
      arguments: {
        text: '你好，MCP！'
      }
    }
  }),
});

const result = await response.json();
console.log(result);
```

### 浏览器客户端
```html
<!DOCTYPE html>
<html>
<head>
    <title>MCP SSE客户端</title>
</head>
<body>
    <div id="messages"></div>
    
    <script>
        // 建立SSE连接
        const eventSource = new EventSource('http://localhost:3000/sse');
        
        eventSource.onmessage = (event) => {
            const data = JSON.parse(event.data);
            document.getElementById('messages').innerHTML += 
                '<p>' + JSON.stringify(data) + '</p>';
        };
        
        // 调用MCP工具
        async function callTool() {
            const response = await fetch('http://localhost:3000/mcp', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id: 1,
                    method: 'tools/call',
                    params: {
                        name: 'get_current_time',
                        arguments: {}
                    }
                }),
            });
            
            const result = await response.json();
            console.log(result);
        }
    </script>
</body>
</html>
```

## 🔧 扩展开发

### 添加新工具

1. 在 `src/server.js` 的工具列表中添加新工具定义
2. 在 `CallToolRequestSchema` 处理器中添加对应的处理逻辑

```javascript
// 添加到工具列表
{
  name: "my_new_tool",
  description: "我的新工具",
  inputSchema: {
    type: "object",
    properties: {
      param1: {
        type: "string",
        description: "参数1",
      },
    },
    required: ["param1"],
  },
}

// 添加处理逻辑
case "my_new_tool":
  return {
    content: [
      {
        type: "text",
        text: `处理结果: ${request.params.arguments.param1}`,
      },
    ],
  };
```

## ⚙️ 配置

### 天气API配置

要使用真实的天气数据，请配置 `config/weather.json`：

1. 访问 [OpenWeatherMap](https://openweathermap.org/api) 申请免费API key
2. 编辑 `config/weather.json`：
   ```json
   {
     "openweathermap": {
       "apiKey": "your_actual_api_key_here",
       "baseUrl": "https://api.openweathermap.org/data/2.5",
       "enabled": true
     }
   }
   ```

如果未配置真实API，系统将使用预设的模拟数据。

## 🌍 环境变量

- `PORT` - 服务器端口（默认: 3000）

## 📄 许可证

MIT

## 🤝 贡献

欢迎提交Issue和Pull Request！

## 📞 支持

如有问题，请创建Issue或联系维护者。