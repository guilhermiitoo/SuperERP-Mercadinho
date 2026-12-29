# JN Comercial · Caixa — Guia de instalação e uso

Guia prático para quem vai instalar e usar o caixa do mercadinho no dia a dia.
Leva uns 10 minutos para ler inteiro; depois serve de consulta.

---

## Sumário

1. [O que é o sistema](#1-o-que-é-o-sistema)
2. [O que você precisa](#2-o-que-você-precisa)
3. [Instalação](#3-instalação)
4. [Primeira abertura](#4-primeira-abertura)
5. [Quem pode fazer o quê](#5-quem-pode-fazer-o-quê)
6. [O dia a dia do caixa](#6-o-dia-a-dia-do-caixa)
7. [Produtos e estoque](#7-produtos-e-estoque)
8. [Vendas, devoluções e relatórios](#8-vendas-devoluções-e-relatórios)
9. [Configurações](#9-configurações)
10. [Salvamento automático e cópias de segurança](#10-salvamento-automático-e-cópias-de-segurança)
11. [Treinar sem mexer nos dados reais](#11-treinar-sem-mexer-nos-dados-reais)
12. [Atualizar, trocar de computador e desinstalar](#12-atualizar-trocar-de-computador-e-desinstalar)
13. [Problemas comuns](#13-problemas-comuns)
14. [Atalhos de teclado](#14-atalhos-de-teclado)
15. [Rotina recomendada](#15-rotina-recomendada)

---

## 1. O que é o sistema

O **JN Comercial · Caixa** é o programa de frente de caixa do mercadinho:
passa produtos (leitor de código de barras ou digitando), recebe em dinheiro,
Pix ou cartão, imprime comprovante, controla estoque, fechamento de caixa e
mostra relatórios.

Pontos importantes:

- **Funciona sem internet.** Tudo roda e fica salvo **no próprio computador**.
- **Um computador só.** O sistema foi feito para ficar em um único PC do caixa.
  Ele não abre duas vezes ao mesmo tempo, para não misturar dados.
- **Comprovante não fiscal.** O sistema não emite NFC-e/cupom fiscal. Pix e
  cartão são conferidos na maquininha/no app do banco; o sistema só registra.

---

## 2. O que você precisa

| Item | Recomendado |
|---|---|
| Computador | Windows 10 ou 11, 64 bits, 4 GB de RAM ou mais |
| Espaço em disco | ~800 MB para o programa + espaço para as cópias |
| Leitor de código de barras | Qualquer leitor USB que "digita" o código (modo teclado) |
| Impressora | Opcional. Térmica de 58/80 mm ou impressora comum instalada no Windows |
| Pendrive ou HD externo | Fortemente recomendado, para guardar cópias fora do PC |

---

## 3. Instalação

Não precisa instalar nada antes (nem Node, nem banco de dados).

1. Baixe o arquivo **`JN-Comercial.zip`**.
2. Clique com o botão direito no `.zip` → **Extrair tudo…** e escolha a pasta
   onde o sistema vai ficar. **Pode ser uma pasta da rede.**
3. Abra a pasta **JN Comercial** e dê dois cliques em **`JN Comercial - Caixa`**.
4. Se aparecer **"O Windows protegeu o computador"**, clique em
   **Mais informações → Executar assim mesmo**. Isso acontece porque o programa
   não tem assinatura digital paga.

Para ter o ícone na Área de Trabalho: botão direito em `JN Comercial - Caixa` →
**Enviar para → Área de trabalho (criar atalho)**. Não tire o programa da pasta.

### O que tem na pasta

| Pasta ou arquivo | Para que serve |
|---|---|
| **JN Comercial - Caixa** | Abre o sistema |
| **Backup** | Cópias automáticas: `Estoque` e `Vendas` (Excel) e `Banco de dados` (cópia completa) |
| **Logins** | Planilha com o login e o código de recuperação de cada pessoa. **Deixe só o dono abrir esta pasta** |
| **Manual** | Este guia |
| **Sistema** | Arquivos do programa. Não mexa |

> **Pasta na rede:** na primeira vez, o sistema leva um ou dois minutos se
> preparando neste computador. Depois abre rápido. As vendas ficam gravadas no
> computador do caixa e os backups vão para a pasta da rede; se a rede cair, o
> caixa continua vendendo.

---

## 4. Primeira abertura

Abra **JN Comercial - Caixa**. Na primeira vez aparece a tela de configuração:

1. **Nome do estabelecimento** — ex.: `JN Comercial`.
2. **Seu login** e **senha** — esse é o usuário **Proprietário** (dono). Escolha
   uma senha que só você saiba.
3. **Código de recuperação** — serve para criar outra senha se você esquecer a
   sua. Ele também fica na planilha da pasta **Logins**.
4. **Fuso horário** — deixe `America/Sao_Paulo` (ou o da sua região).

Depois de entrar, faça nesta ordem:

1. **Configurações → Estabelecimento**: confira nome, cor e logo (já vêm com a
   identidade da JN Comercial).
2. **Configurações → Impressão**: escolha a impressora (ou deixe para depois e
   use PDF).
3. **Configurações → Cópias de segurança**: se tiver um pendrive/HD externo
   fixo, use **Escolher destino** e aponte para ele.
4. **Configurações → Usuários**: crie um usuário para **cada** pessoa que vai
   operar o caixa. Nunca compartilhe o login do dono.
5. **Produtos**: cadastre os produtos (um a um ou por **Importar CSV**).

### 4.1 Criar um login novo

Na tela de entrada, clique em **Criar login novo**. O sistema pergunta primeiro
qual estoque esse login vai usar:

| Escolha | Quando usar | O que acontece |
|---|---|---|
| **Usar o mesmo estoque** | Mais uma pessoa vai trabalhar na mesma loja | Mesmos produtos, vendas e caixa. Pede a senha **ou** o código de recuperação do dono |
| **Criar um estoque novo** | Outra loja, ou começar do zero | Tudo separado e vazio: produtos, vendas, caixa, logins e backup. O estoque atual não muda |

Quando existe mais de um estoque, aparece o campo **Estoque** na tela de entrada.
Escolha ali em qual você quer entrar; o sistema lembra do último. As cópias do
estoque novo ficam em `Backup\Loja - (nome)` e a planilha em `Logins\Loja - (nome)`.

> Não dá para juntar dois estoques depois. Para trazer só os produtos de um para o
> outro, exporte e importe pelo CSV em **Produtos**.

---

## 5. Quem pode fazer o quê

| Perfil | Pode |
|---|---|
| **Operador** | Abrir/fechar caixa, vender, suspender e retomar venda, consultar produtos, estoque e vendas. **Não** muda preço nem dá desconto. |
| **Gerente** | Tudo do operador + descontos, alterar preço na venda, devoluções, relatórios e configurações da loja. |
| **Proprietário** | Tudo + cadastro de usuários, cópias de segurança e restauração. |

Tudo que é feito fica registrado com o usuário que fez (auditoria).

---

## 6. O dia a dia do caixa

### 6.1 Entrar

Digite login e senha. Para sair rapidinho do balcão, clique no botão com seu
nome (no canto da tela) para **sair da sessão** — a venda em andamento fica
guardada na sua conta e volta quando você entrar de novo.

### 6.2 Abrir o caixa

Na tela **Caixa** ("Vamos vender?"), clique em **Abrir caixa** e informe o
dinheiro de troco que está na gaveta (fundo de caixa).

### 6.3 Passar os produtos

A tela de venda tem três partes:

- **Barra de leitura** (em cima, largura toda): é onde tudo começa.
- **Venda atual** (logo abaixo): os itens, quantidades e o total.
- **Consulta de produtos** (barra lateral esquerda, abaixo de Configurações):
  apoio para achar código de fruta, verdura, pão etc. sem sair da venda.

Como lançar um item:

| Situação | O que fazer |
|---|---|
| Produto com código de barras | Passe no leitor. Ele lança sozinho. |
| Sabe o código interno | Digite o código e **Enter**. |
| Não sabe o código | Digite parte do nome (ex.: `banana`). Se só um produto bater, ele entra direto; se vários, aparecem na **Consulta de produtos** — clique no certo. |
| Produto pesado (KG) | Escolha o produto e digite o peso com vírgula (ex.: `0,750`). |

Na **Consulta de produtos** cada cartão mostra **descrição, preço e código**.
Sem pesquisar nada, ela já lista os itens sem código de barras (os de pesar),
que são os que mais dão trabalho no balcão.

Para corrigir: ajuste a quantidade direto na linha do item ou remova o item.
Desconto e alteração de preço só aparecem para gerente/proprietário.

### 6.4 Receber

1. Aperte **F4** (ou clique em **Receber pagamento**).
2. Escolha a forma: **Dinheiro**, **Pix** ou **Cartão**.
   - Dinheiro: digite o valor entregue; o troco aparece.
   - Pix/cartão: confira no app/maquininha **antes** de confirmar.
   - Pagamento dividido: adicione outra forma de pagamento.
3. **Confirmar venda**. O comprovante sai na impressora (se configurada).

> Se a impressora falhar, **a venda já está salva**. Reimprima em
> **Vendas → Detalhes → Comprovante / segunda via**. Nunca cobre o cliente de novo.

### 6.5 Suspender, retomar e cancelar

- **Suspender**: guarda a venda (ex.: cliente foi buscar algo) sem mexer em
  estoque nem dinheiro. Para continuar, aperte **F8**.
- **Cancelar venda**: descarta a venda que está em andamento.
- Se o computador desligar no meio de uma venda, entre com o **mesmo usuário**:
  o rascunho volta. Venda já confirmada não volta como rascunho (já está salva).

### 6.6 Fechar o caixa

1. Clique em **Fechar caixa**.
2. **Conte o dinheiro da gaveta** e digite o valor.
3. Só depois de informar o sistema mostra o esperado e a **diferença**
   (fechamento "cego", para a contagem ser honesta).
4. Não some comprovantes de Pix/cartão ao dinheiro.

Ao fechar o caixa o sistema **faz uma cópia de segurança automaticamente**.

---

## 7. Produtos e estoque

### 7.1 Cadastrar produto

**Produtos → Novo produto**:

- **Nome** (descrição que aparece na venda e no comprovante)
- **Código** interno (curto, fácil de digitar — ex.: `101` para banana)
- **Código de barras** (opcional; passe o leitor no campo)
- **Unidade**: unidade (UN) ou **quilograma (KG)** para os pesáveis
- **Preço**, **custo de referência** (opcional) e **estoque mínimo**

### 7.2 Foto do produto

Em **Produtos → Editar** (ou **Novo produto**), clique em **Escolher foto** e
selecione uma imagem do computador. Também dá para arrastar o arquivo até o quadro.

- Serve foto de celular em pé ou deitada. O sistema corta em **quadrado** e
  diminui o arquivo sozinho (fica com menos de 100 KB).
- **Arraste a foto** para enquadrar e use o **Zoom** para aproximar.
- **Foto inteira** mostra tudo, com borda branca.

A foto aparece na lista de produtos, na consulta do caixa e na venda atual. Fotos
**HEIC** do iPhone precisam ser convertidas para JPG antes.

### 7.3 Importar vários produtos (CSV)

**Produtos → Importar CSV**: escolha um arquivo `.csv` (pode ser exportado do
Excel), ligue cada coluna do arquivo ao campo certo em **Mapeamento de
colunas** e confira antes de importar. Dá para **atualizar por código interno**
os produtos que já existem.

### 7.4 Estoque

Em **Estoque → Movimentar**:

| Tipo | Quando usar |
|---|---|
| **Entrada de mercadoria** | Chegou fornecedor. Informe quantidade em unidades base (ou nº de caixas) e o custo **por unidade** (caixa de 12 por R$ 60,00 → R$ 5,00). |
| **Inventário por contagem** | Contou a prateleira. Digite o **total contado**; o sistema mostra a diferença. |
| **Perda / descarte** | Estragou, venceu, quebrou. Informe a quantidade que saiu. |

O filtro **Abaixo do mínimo ou no limite** mostra o que precisa repor.

---

## 8. Vendas, devoluções e relatórios

- **Vendas**: histórico com filtro por data e operador. Em **Detalhes →
  Comprovante / segunda via** dá para reimprimir.
- **Devolução** (gerente): **Vendas → Detalhes → Devolver itens**. Informe
  quantidade, motivo, se volta ao estoque ou vai para descarte e a forma do
  reembolso. Pix/cartão são estornados fora do programa.
- **Relatórios** (gerente/proprietário): vendas brutas e líquidas, ticket
  médio, por forma de pagamento, produtos mais vendidos, margem estimada,
  fechamentos de caixa e devoluções. **Exportar vendas** e **Exportar movimentos**
  geram CSV para abrir no Excel.

---

## 9. Configurações

| Seção | O que tem |
|---|---|
| **Estabelecimento** | Nome do mercadinho, fuso horário, cor principal e logo |
| **Impressão** | Impressora instalada, papel, margens, vias (1 a 3) e "imprimir ao concluir venda" |
| **Cópias de segurança** | Onde está o banco, pasta das cópias, última cópia, **Fazer backup**, **Escolher destino**, **Restaurar**, retenção |
| **Modelo do comprovante** | Editor do que sai impresso em cada venda |
| **Usuários** | Criar, editar e desativar usuários (somente o proprietário) |

### 9.0 Impressão direta (Elgin i8 e outras térmicas)

Use quando a impressora não tem driver para o computador (por exemplo, notebook
com processador ARM/Snapdragon) ou quando ela imprime símbolos sem parar.

1. Se houver documentos presos na fila da impressora no Windows, cancele todos.
2. Em **Configurações → Impressão → Como a impressora está ligada**, escolha:
   - **Direta, por cabo de rede** (recomendado): ligue a impressora no mesmo
     roteador do computador.
   - **Direta, por USB**: ligue o cabo e deixe em **Automática**.
3. Clique em **Procurar impressora** e escolha a que aparecer. Na rede, também dá
   para digitar o IP.
4. Clique em **Salvar impressão**, depois em **Prévia / teste → Imprimir**.

O papel é cortado sozinho e o modelo do comprovante sai igual à prévia. Só existe
no programa instalado, não na versão do navegador.

### 9.1 Editar o comprovante impresso

**Configurações → Modelo do comprovante** (somente o proprietário).

1. Clique em **Criar modelo**. Ele abre já com o modelo padrão montado.
2. Mexa à vontade, como num editor de foto:
   - **arraste** qualquer coisa para outro lugar;
   - **dois cliques** num texto para escrever;
   - puxe a **bolinha do canto** para aumentar ou diminuir;
   - em **Adicionar**, coloque texto, linha, imagem ou logo;
   - em **Dados da venda**, coloque campos que se preenchem sozinhos (total,
     troco, cliente, operador…);
   - **Ctrl+Z** desfaz e **Delete** apaga.
3. Clique em **Testar** para ver e imprimir uma venda de exemplo.
4. Dê um nome e clique em **Salvar e usar nas vendas**.

Você pode guardar até 20 modelos (Natal, promoção…) e trocar com o botão
**Usar**. O **Modelo padrão** nunca é apagado.

> O aviso **"Não é documento fiscal"** pode mudar de lugar, mas sai sempre: o
> sistema ainda não emite nota fiscal (NFC-e).

---

## 10. Salvamento automático e cópias de segurança

### 10.1 Não existe botão "salvar"

Cada venda, produto ou movimentação é **gravada no banco no mesmo instante**.
Se faltar luz, o que já foi confirmado está salvo.

### 10.2 Onde ficam os dados

| O quê | Onde |
|---|---|
| Vendas e cadastros em uso | No computador do caixa: `%APPDATA%\supererp-mercadinho\data` |
| **Estoque em Excel** | `Backup\Estoque`, um arquivo por dia |
| **Histórico de vendas em Excel** | `Backup\Vendas`, um arquivo por dia com **todas** as vendas |
| Cópia completa, para restaurar | `Backup\Banco de dados` |
| Cópias de reserva | No computador do caixa: `%APPDATA%\supererp-mercadinho\data\backups` |

A pasta **Backup** fica junto do `JN Comercial - Caixa`. Para abri-la de dentro
do sistema: **Configurações → Abrir pasta de backup**.

A planilha de vendas tem abas de resumo por dia, vendas, itens vendidos,
devoluções e fechamentos de caixa. A de estoque tem o saldo de cada produto (com
aviso do que repor) e todas as movimentações.

### 10.3 Quando a cópia é feita sozinha

| Momento | Excel | Banco de dados |
|---|---|---|
| Ao abrir o sistema, ou no primeiro login do dia | Uma vez por dia | Uma vez por dia |
| Durante o dia | — | A cada **2 horas**, se houve movimento |
| **Fechamento de caixa** e ao fechar o programa | Atualiza o do dia | Se houve movimento |

O sistema guarda os **últimos 60 arquivos** de cada pasta e apaga os mais antigos
sozinho (dá para mudar entre 3 e 90). Para gerar na hora, use
**Configurações → Gerar Excel agora**.

Se a rede estiver fora do ar, aparece um aviso amarelo e o sistema tenta de novo
a cada 10 minutos. As planilhas são cópias para consulta: mudar algo nelas **não**
muda o sistema.

### 10.4 A regra de ouro: tenha uma cópia FORA do computador

Se a pasta **Backup** está na rede, ela já fica fora do computador do caixa. Se
está no próprio computador, **toda semana** copie a pasta para um pendrive, ou
aponte **Configurações → Escolher destino** para um HD externo.

### 10.5 Restaurar uma cópia

Use só quando precisar voltar o sistema para um ponto anterior:

1. Entre como **proprietário** e **feche o caixa** do dia.
2. **Configurações → Cópias de segurança → Restaurar**.
3. Escolha o arquivo `.sqlite` (o nome tem a data e o motivo, ex.:
   `supererp-2026-12-16T18-30-00-000Z-fechamento-de-caixa.sqlite`).
4. Confirme. O sistema faz uma cópia do estado atual antes, verifica o arquivo
   e troca o banco.
5. Entre de novo com um usuário/senha que **existia na época da cópia**.

> ⚠️ Restaurar volta **tudo** para o momento da cópia (vendas, produtos,
> usuários). O que foi feito depois daquela cópia não é juntado automaticamente.

---

## 11. Treinar sem mexer nos dados reais

O programa instalado não traz dados de teste. Para treinar alguém, use a versão
de teste no navegador (GitHub Pages), que já vem com produtos e vendas de exemplo
e não tem ligação com o caixa.

| Login | Senha | Perfil |
|---|---|---|
| `dono` | `mercado123` | Proprietário |
| `gerente` | `gerente123` | Gerente |
| `joao` | `caixa1234` | Operador |
| `ana` | `caixa1234` | Operadora |

---

## 12. Atualizar, trocar de computador e desinstalar

### Atualizar para uma versão nova

1. Feche o caixa e faça **Fazer backup** em Configurações.
2. Feche o programa.
3. Extraia o `.zip` novo **por cima** da pasta atual e abra o sistema.

Os dados **não** são apagados: eles ficam em `%APPDATA%`, separados do programa.

### Trocar de computador

1. No PC antigo: feche o caixa, **Fazer backup**, copie o arquivo `.sqlite` mais
   recente de `Backup\Banco de dados` para um pendrive.
2. No PC novo: instale, crie uma configuração inicial qualquer, entre como
   proprietário e use **Restaurar** com o arquivo do pendrive.
3. Entre com o login/senha do PC antigo. Pare de usar o PC antigo como caixa.

### Desinstalar

Apague as pastas `Sistema` e `%LOCALAPPDATA%\JN Comercial`. Os dados em
`%APPDATA%\supererp-mercadinho` e a pasta `Backup` **continuam**; apague só se
tiver certeza.

---

## 13. Problemas comuns

| Problema | Solução |
|---|---|
| Tela de erro ao abrir | Abra sempre pelo `JN Comercial - Caixa`, nunca pelo programa de dentro da pasta `Sistema`. |
| "Não encontrei a pasta Sistema" | O `.zip` não foi extraído inteiro, ou o programa foi tirado da pasta. Extraia de novo. |
| "O caixa já é usado no computador…" | Outro computador é o dono desta pasta. Clique em **Sair** e use o outro, a menos que este vá substituí-lo. |
| Aviso amarelo de backup em Excel | A pasta de backup não respondeu. Confira a rede; o sistema tenta de novo sozinho. |
| O antivírus bloqueou o programa | Acontece com programa novo sem assinatura digital. Em computador da empresa, peça à TI para liberar. Não desligue o antivírus. |
| "O Windows protegeu o computador" | **Mais informações → Executar assim mesmo**. |
| O programa "não abre" ao clicar de novo | Ele já está aberto: procure na barra de tarefas. Só abre uma vez. |
| Leitor não lança o produto | Clique na barra de leitura (ou aperte **F2**) e passe de novo. Confira se o código de barras está cadastrado no produto. |
| Impressora não imprime | Confira em **Configurações → Impressão**. A venda já está salva; reimprima em **Vendas → Detalhes → Comprovante / segunda via**. |
| Esqueci a senha (operador/gerente) | O proprietário redefine em **Configurações → Usuários**. |
| Esqueci a senha ou o login | Abra a planilha da pasta **Logins** e veja seu login e código. Na tela de entrada, clique em **Esqueci a senha ou o login**, digite o código e crie outra senha. O código muda depois de usado. |
| Alguém viu a planilha de Logins | Use o código de cada pessoa uma vez para trocar a senha: o código antigo deixa de valer. |
| Aviso de falha na cópia externa | O pendrive/HD não está conectado. A cópia interna foi feita; conecte o dispositivo e clique em **Fazer backup**. |

---

## 14. Atalhos de teclado

| Tecla | Ação |
|---|---|
| **F2** | Ir para a barra de leitura |
| **Enter** | Lançar o código lido/digitado |
| **F4** | Receber pagamento |
| **F8** | Retomar venda suspensa |
| **Esc** | Fechar janela aberta |
| **Tab / Shift+Tab** | Andar entre os campos |

---

## 15. Rotina recomendada

**Todo dia**

- [ ] Abrir o caixa com o troco contado
- [ ] Cada operador com seu próprio login
- [ ] Fechar o caixa contando o dinheiro (gera cópia automática)

**Toda semana**

- [ ] Copiar a pasta `Backup` para um pendrive (se ela não estiver na rede)
- [ ] Olhar **Estoque → Abaixo do mínimo** e fazer o pedido

**Todo mês**

- [ ] Inventário por contagem dos itens que mais vendem
- [ ] Conferir os relatórios do mês (vendas, margem, devoluções)
- [ ] Abrir a planilha mais nova de `Backup\Vendas` e conferir se está em dia
