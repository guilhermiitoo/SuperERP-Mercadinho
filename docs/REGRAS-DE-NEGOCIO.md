# Regras de negócio

## Precisão

Dinheiro em centavos inteiros; quantidade em milésimos (1000 = 1 UN ou 1 KG). UN só aceita múltiplos de 1000. KG aceita três casas decimais. Arredondamento half-up no total bruto de cada linha. Multiplicação monetária usa BigInt para evitar perda de precisão antes do arredondamento.

Desconto do item é um valor absoluto em centavos. Desconto da venda é rateado sobre as linhas após os descontos de item, por maiores restos, desempate pela ordem dos itens. A soma dos totais coincide com o total da venda. Reembolsos usam diferenças entre parcelas acumuladas do total histórico, preservando todos os centavos ao devolver a última fração.

## Venda e idempotência

O identificador do rascunho é único em sales. Repetir checkout retorna a mesma venda, sem refazer estoque, dinheiro ou pagamento. Rascunho não faz reserva de estoque. No checkout, o serviço agrega quantidades por produto, valida ativo/quantidade/preço/saldo e grava tudo numa transação IMMEDIATE. Exceção por gerente/proprietário exige motivo; não cria entrada fictícia de estoque.

Caixa fechado impede novas vendas e devoluções, mas reconsultar uma finalização já confirmada continua permitido. Rascunhos são privados por operador e persistidos a cada alteração confirmada; nunca dependem só de localStorage.

## Dinheiro

Pagamentos têm valor entregue, aplicado e troco. Pix/cartão precisam de confirmação manual e não geram troco. Só uma linha de dinheiro por venda. O aplicado total deve corresponder ao valor da venda. Vendas gratuitas aceitam dinheiro zero, sem criar cobrança.

Esperado = fundo inicial + vendas em dinheiro + reforços − sangrias − devoluções em dinheiro. Pix/cartão ficam separados. Fechamento guarda esperado, contado, diferença e responsável, sem revelar o esperado na tela de contagem. Não se reabre/edita fechamento; operações posteriores entram em um novo caixa.

## Estoque e devoluções

Entrada: quantidade base por embalagem × número de embalagens. Custo informado é explicitamente por UN ou KG, nunca o custo total da caixa. Inventário exige o saldo visto na prévia, rejeitando confirmação se ele tiver mudado. Perdas não podem exceder o saldo. Saldo inicial só antes de qualquer movimento.

Devolução é limitada pelo vendido menos o já devolvido. Identificador único torna a devolução idempotente. Com retorno, há movimento positivo de estoque; descarte não repõe. Reembolso é manual, autorizado por gerente/proprietário, registrado no caixa atual e sem alterar o fechamento original.

## Relatórios

Vendas líquidas = bruto − descontos − devoluções ocorridas no período. Devolução de venda antiga pode tornar o período negativo. Ticket médio = vendas após descontos / quantidade de vendas; devoluções ficam separadas. Produtos mais vendidos mostram saídas brutas de venda, não descontam devoluções.

Margem bruta estimada = vendas líquidas − custo de referência das saídas + custo de referência das devoluções. Custos são arredondados por movimento e não representam custo médio contábil. Havendo item sem custo, não exibir margem como se fosse custo zero. Não inclui despesas, taxas ou tributos.

Timestamps em ISO UTC; filtros por data civil do fuso configurado no estabelecimento. Mudar o fuso altera o agrupamento em relatórios, não os instantes históricos.
