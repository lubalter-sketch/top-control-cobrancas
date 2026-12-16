# Cobranças | Top Control

Página estática para processar o relatório **Relação de Contas a Receber**
da Top Control e cruzar os títulos vencidos com o código de cliente da primeira aba
do faturamento. O aplicativo confere o saldo por cliente e o total do PDF.
As divergências bloqueiam a atualização para revisão do arquivo.

## Usar

1. Na primeira rodada, selecione o faturamento Excel e o relatório PDF.
2. Nas próximas rodadas, selecione apenas o novo PDF. A base fica no armazenamento
   do navegador, neste dispositivo. Para usar outro faturamento, selecione o novo Excel.
3. Clique em um cliente para revisar e copiar a mensagem para WhatsApp ou abrir
   o rascunho no aplicativo de e-mail padrão.
4. Baixe o Excel atualizado para levar a sinalização à Aba 01. O download é uma cópia.
   Clientes fora da base aparecem no filtro **Pendências antigas**. Códigos que aparecem
   em mais de uma linha da base ficam em **Revisar código duplicado**.

O relatório e a planilha são processados no navegador. O ZIP contém apenas código
e dependências da página. Arquivos de clientes não devem ser adicionados ao repositório.
As mensagens permanecem na sessão aberta, e nenhum envio é feito automaticamente.
Para limpar a base salva, use **Remover base deste navegador**.

## Publicar no GitHub Pages

Envie o conteúdo desta pasta a um repositório novo no GitHub. Em **Settings → Pages**,
selecione **Deploy from a branch**, a ramificação `main` e a pasta `/docs` e clique
em **Save**. A pasta `docs` já contém a versão pronta para servir por HTTPS.
As opções de visibilidade do site dependem do plano e das configurações do GitHub.

Documentação: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

## Alterar ou testar o código

Com Node.js 20 ou superior, execute `npm ci` e `npm run build`.
Use um servidor HTTP estático local para servir `docs`. A página carrega módulos
e o leitor de PDF em um worker, recursos que podem ser bloqueados ao abrir por `file://`.
