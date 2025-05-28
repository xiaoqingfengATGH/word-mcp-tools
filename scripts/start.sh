#!/bin/bash

echo "🚀 启动MCP SSE服务器..."

# 检查Node.js版本
node_version=$(node -v)
echo "Node.js版本: $node_version"

# 检查依赖
if [ ! -d "node_modules" ]; then
    echo "📦 安装依赖..."
    npm install
fi

# 启动服务器
echo "🌟 启动服务器..."
npm start 