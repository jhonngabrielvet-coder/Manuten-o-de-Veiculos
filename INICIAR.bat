@echo off
chcp 65001 >nul
cd /d "%~dp0backend"
where node >nul 2>nul || (echo Instale o Node.js 20 ou superior em https://nodejs.org e tente de novo. & pause & exit /b 1)
if not exist node_modules (
  echo Instalando dependencias...
  call npm install || goto erro
)
if not exist ..\backend\data\manutencao.db (
  echo Criando dados de demonstracao...
  call npm run seed
)
start "" http://localhost:3000
echo Servidor iniciando. Para encerrar, feche esta janela ou pressione Ctrl+C.
call npm start
goto fim
:erro
echo Ocorreu um erro. Veja as mensagens acima.
:fim
pause
