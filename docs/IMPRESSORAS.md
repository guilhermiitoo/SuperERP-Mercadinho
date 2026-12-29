# Impressoras e comprovantes

Use uma impressora instalada pelo sistema operacional, com driver funcional. O programa lista dispositivos via Electron. Configure nome, papel 58/80 mm, margem, número de vias e impressão automática. Salve e use Prévia/teste.

Comprovantes de venda têm identificação, horário no fuso da loja, operador, itens, quantidades, preços, descontos, total, pagamentos e troco. A inscrição **COMPROVANTE NÃO FISCAL** é visível. Não há chave fiscal ou QR fiscal fictício. A demonstração é marcada. Reimpressões após envio/PDF são marcadas SEGUNDA VIA.

Também há fechamento e devolução. Prévia funciona sem impressora; PDF usa o mecanismo de impressão do Chromium. Na impressão física, largura é passada ao driver e o formato contínuo/paginação depende dele. Configure o papel correto no Windows e homologue cupons curtos e longos.

Falha no spooler não desfaz a venda e não repete pagamento. O log distingue envio aceito e falha; aceitação pelo spooler não comprova saída do papel. PDF salvo é diferente de impressão física. Cancelar um diálogo não conclui impressão.

## Impressão direta

`src/electron/direct-print.ts` fotografa o comprovante a 203 dpi e envia como imagem ESC/POS (`GS v 0`) com corte (`GS V 66`), sem driver: por TCP na porta 9100 ou pelo dispositivo `usbprint` do Windows. Testada com uma impressora simulada na rede; a Elgin i8 física e o caminho USB ainda não foram homologados.

Não há abertura de gaveta ou comunicação com balança. Esses recursos dependem de modelo e compatibilidade ainda não informados. Nenhuma impressora física foi testada nesta entrega.
