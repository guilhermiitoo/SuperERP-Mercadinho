# Instalação

## Desenvolvimento

Node.js 24, npm e Git; conexão na instalação das dependências. Use `npm ci`, `npm run build` e `npm run dev`. `npm run demo` abre perfil separado. Nenhum servidor web precisa ser iniciado.

## Windows

Alvo: Windows 11 x64 com atualizações do sistema. Antes de oferecer suporte a outra versão, conferir compatibilidade oficial do Electron escolhido e executar homologação específica. Em uma máquina Windows de desenvolvimento:

```powershell
npm ci
npm run build
npm test
npm run test:ui
npm run pacote
```

O pacote fica em `release/JN Comercial`: extraia o `.zip` e abra o `JN Comercial - Caixa.exe`, sem instalador. O usuário final não precisa instalar Node.js para abrir o aplicativo empacotado. O programa ainda não tem assinatura digital de distribuidor; providenciar assinatura para distribuição comercial.

No GitHub Actions, o workflow de verificação inclui a montagem Windows e upload do artefato `JN-Comercial-Windows`, condicionado ao sucesso. Capturas do smoke test são outro artefato. Não foi feito deploy público.

## Atualizar

Feche o caixa, faça backup externo e feche o aplicativo antes de instalar a nova versão. Não existe atualização automática durante uma venda. O processo guarda os dados em userData, separado dos arquivos instalados. Na abertura após mudança de versão há cópia prévia; migrações também fazem cópia prévia. Versão de banco mais nova é rejeitada.

## Desinstalar

O instalador não está configurado para apagar app data. Faça backup antes de desinstalar. Exclusão manual do perfil apaga dados locais e só deve ser feita com decisão explícita do proprietário.

## Verificações

A lista do que foi realmente executado está em TESTES.md. Montar um executável em Linux não significa ter instalado ou testado o programa no Windows.
