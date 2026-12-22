@echo off
rem Abre o caixa. Se esta pasta estiver na rede (ou fora do disco do Windows),
rem o programa roda de uma copia neste computador, porque nao funciona direto
rem da rede. Backup e Logins continuam nesta pasta.
setlocal
title JN Comercial - Caixa
set "RAIZ=%~dp0"
set "RAIZ=%RAIZ:~0,-1%"
set "ORIGEM=%RAIZ%\Sistema"
set "RODAR=%ORIGEM%"
set "PROGRAMA=SuperERP Mercadinho.exe"

if not exist "%ORIGEM%\%PROGRAMA%" goto incompleto
if not exist "%ORIGEM%\versao.txt" goto incompleto
if /I "%~d0"=="%SystemDrive%" goto abrir

set "RODAR=%LOCALAPPDATA%\JN Comercial\Sistema"
if not exist "%RODAR%\versao.txt" goto copiar
fc /b "%ORIGEM%\versao.txt" "%RODAR%\versao.txt" >nul 2>&1
if not errorlevel 1 goto abrir

:copiar
echo.
echo   Preparando o sistema neste computador...
echo   Isso acontece so na primeira vez e quando sai versao nova.
echo.
rem A marca de versao vai por ultimo: uma copia interrompida recomeca.
if exist "%RODAR%\versao.txt" del /q "%RODAR%\versao.txt"
robocopy "%ORIGEM%" "%RODAR%" /MIR /XF versao.txt /R:3 /W:2 /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto falhou
copy /y "%ORIGEM%\versao.txt" "%RODAR%\versao.txt" >nul
if errorlevel 1 goto falhou

:abrir
start "" /D "%RODAR%" "%RODAR%\%PROGRAMA%" "--pasta=%RAIZ%" %*
exit /b 0

:incompleto
echo.
echo   Nao encontrei a pasta "Sistema" ao lado deste arquivo.
echo   Extraia o .zip inteiro (botao direito, Extrair tudo) e abra de novo.
echo.
pause
exit /b 1

:falhou
echo.
echo   Nao foi possivel preparar o sistema neste computador.
echo   Se o caixa ja estiver aberto, feche e tente de novo.
echo   Verifique tambem a rede e o espaco livre no disco C:.
echo.
pause
exit /b 1
