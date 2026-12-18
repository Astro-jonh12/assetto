# Homologação privada no Cloudflare Workers

Use apenas para testes internos. O Worker separado assetto atende os arquivos estáticos com autenticação HTTP Basic sobre HTTPS. Use o wrangler.jsonc da raiz. Evite os workflows herdados, o diretório out diretamente ou um upload público pelo Pages. A proteção depende da execução do Worker antes de cada arquivo.

## Preparar

Na raiz de um checkout limpo, com Node 24 e sem arquivos .env*, conteúdo de desenvolvimento em public/ ou credenciais de produção, execute os comandos abaixo. Não inclua segredos no build. O prefixo NEXT_PUBLIC incorpora valores ao JavaScript enviado ao navegador.

```sh
npm ci --ignore-scripts --no-audit --no-fund
NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_HOSTED_CONTENT=0 npm run build
node_modules/.bin/wrangler deploy --dry-run
```

O preparo substitui apenas deploy/preview/.wrangler/site, que é descartável. O Wrangler executa stage.mjs --private-fixtures automaticamente antes do deploy e do desenvolvimento local. A opção inclui o Test Pad (CC0) como mod e o Pontiac de teste (CC BY-NC-SA 4.0, somente uso não comercial). Conserve os créditos e licenças dos pacotes. Não redistribua o pacote de homologação como jogo público.

## Verificar localmente

Em terminais separados, use a senha fictícia apenas em localhost.

```sh
node_modules/.bin/wrangler dev --local --port 8794 --var PREVIEW_PASSWORD:local-test-fixture-only
node deploy/preview/check.mjs --private-fixtures
```

A simulação verifica o bloqueio sem configuração, autenticação, arquivos do manifesto e isolamento em /play. O cache offline via sw.js fica desativado para não manter uma cópia offline privada. Um aviso de registro do service worker é esperado. Não há launcher, contas, multiplayer hospedado, placares ou API de produção. Use um perfil de navegador exclusivo e limpe os dados do site após testar. A senha Basic pode ficar memorizada pelo navegador.

## Workers Builds

Use a raiz do repositório, branch main, Node 24, build `npm run build` e deploy `npx wrangler deploy`. A conta vem da integração do Cloudflare. Não configure LIBRECORSA_CONTENT_KEY nem NEXT_PUBLIC_HOSTED_CONTENT. Em Settings → Variables and Secrets do Worker assetto, defina PREVIEW_PASSWORD como Secret de runtime. Não use a senha fictícia de teste. Sem o segredo o site retorna 503.

## Publicar manualmente somente após autorização

Use uma conta própria com workers.dev habilitado e confirme que o nome está livre ou corresponde a esta homologação. Não sobrescreva outro Worker. Confira o ID da conta no painel e selecione a conta correta se houver mais de uma. Use OAuth no computador autorizado ou um token restrito à conta em um gerenciador de segredos. Não envie credenciais pelo chat.

```sh
node_modules/.bin/wrangler login
node_modules/.bin/wrangler whoami
node_modules/.bin/wrangler deploy
node_modules/.bin/wrangler secret put PREVIEW_PASSWORD
```

No primeiro deploy, o Worker responde 503 até receber o segredo. Digite no prompt uma senha aleatória exclusiva de 20 a 128 caracteres ASCII imprimíveis sem espaços. Nunca use a senha local. O usuário é preview. Em atualizações o segredo existente permanece. O Worker atende todas as requisições, inclusive estáticos, e consome a cota de requisições Workers.

Abra a URL HTTPS indicada pelo Wrangler. Verifique 401 em /play sem autenticação, 200 após autenticar e 404 em /api/config após autenticar. Acesse /play?car=mod:test.pontiac-1958/bonneville-58 no celular, confira o Test Pad e o isolamento da página. Se houver problema, desative a rota workers.dev no painel ou restaure a versão anterior em Deployments. Remover o segredo bloqueia o acesso no Worker atual.

## Antes de oferecer a jogadores

A homologação conserva a identidade original. Siga TRADEMARK.md, AGENTS.md e ADDITIONAL-TERMS.md. Adote nome, ícones, URLs e contatos próprios, ofereça o código correspondente da versão publicada e mantenha Powered by LibreCorsa, créditos e licenças. Substitua os pacotes de teste por conteúdo autorizado. Revise privacidade, serviços, cache, rotas e workflows antes de conectar o repositório a qualquer mecanismo de publicação automática.
