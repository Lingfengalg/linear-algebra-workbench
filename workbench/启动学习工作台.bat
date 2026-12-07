@echo off
chcp 65001 >nul
title 线性代数学习工作台 · 本地同步服务端
cd /d "%~dp0"
echo 正在启动线性代数学习工作台 (http://127.0.0.1:8765/) ...
echo 做题进度与错题笔记将实时自动保存在 sync_server\data\study_state.json
echo 按 Ctrl+C 或关闭本窗口即可停止服务。
echo.
python sync_server\server.py --port 8765 --open
pause
