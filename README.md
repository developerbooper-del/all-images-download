# All Images Download

Extensão Chrome Manifest V3 para encontrar imagens na aba atual e baixar as selecionadas. A análise do DOM ocorre localmente e só começa quando você clica em **Analisar aba**.

## Instalação em modo desenvolvedor

1. Abra `chrome://extensions` no Chrome.
2. Ative **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e selecione esta pasta.
4. Fixe a extensão, se desejar, e abra uma página HTTP(S). Páginas internas do Chrome não permitem injeção.

## Uso

Abra o popup e clique em **Analisar aba**. Filtre por dimensões ou formato e selecione as imagens para baixar. As prévias começam desligadas: ative **Ativar prévias** para carregar miniaturas conforme rola a lista, ou clique em **Ver prévia** numa imagem. Pré-vias remotas podem não aparecer se o servidor não permitir CORS.

Arquivos acima de 50 MiB são recusados; o limite total do lote é 100 MiB e o máximo é 200 arquivos. Lotes acima de 25 itens pedem confirmação. HTTP é sinalizado como não criptografado. SVG exige confirmação porque pode conter conteúdo ativo; a extensão baixa o original sem sanitizá-lo.

O usuário é responsável por respeitar os direitos autorais e demais direitos aplicáveis às imagens baixadas.

## Execução local e conexões de rede

O código, a interface e a validação rodam no navegador. A extensão não tem backend, não envia dados a um servidor próprio e não usa telemetria, analytics ou código remoto. Ela não mantém histórico de páginas ou imagens.

O uso não é offline: ao ativar uma prévia ou iniciar um download, o navegador faz uma requisição diretamente ao servidor que hospeda a imagem. Esse servidor pode observar o endereço IP e a URL requisitada, inclusive parâmetros da URL. Pré-vias remotas usam CORS anônimo e `no-referrer`; downloads usam `fetch` com `credentials: 'omit'` e `referrerPolicy: 'no-referrer'`, portanto a extensão não envia cookies ou o endereço da página como referrer. A prévia pode falhar se o servidor não permitir CORS.

Para baixar imagens de outro domínio, o Chrome pode pedir acesso temporário aos hosts das imagens selecionadas. A extensão solicita apenas os hosts do lote e tenta remover as permissões adicionadas quando ele termina. Se o popup ou o navegador for fechado abruptamente, a remoção pode não ocorrer; nesse caso, confira e revogue o acesso em `chrome://extensions` → **Detalhes** → **Acesso ao site**.

## Permissões

| Permissão | Justificativa |
|---|---|
| `activeTab` | Acesso temporário à aba após a ação explícita do usuário. |
| `scripting` | Injeta o coletor somente após o clique em **Analisar aba**. |
| `downloads` | Salva os arquivos validados sem sobrescrever arquivos existentes. |
| `optional_host_permissions` | Declara padrões HTTP(S) opcionais para permitir que o Chrome solicite, durante o download, os hosts exatos das imagens cross-origin selecionadas. Não são concedidos na instalação. |

Não há permissões obrigatórias de host, `tabs`, `storage`, `webRequest`, `history`, `cookies`, `contextMenus` nem `web_accessible_resources`. Não há dependências de terceiros. A CSP das páginas da extensão é `script-src 'self'; object-src 'none'; base-uri 'none'`.

## Testes

Com Node.js instalado, execute `node --test tests/security.test.js`. Os testes cobrem validação de URL, nomes, assinatura de tipos de arquivo e esquema das mensagens.

## Arquivos principais

- `manifest.json`: configuração MV3, permissões e CSP.
- `service-worker.js`: validação de mensagens internas.
- `shared.js`: validação de URLs, nomes, tipos e mensagens.
- `popup.html`, `popup.css`, `popup.js`: interface e varredura sob demanda.
- `tests/security.test.js`: testes automatizados das funções críticas.
- `SECURITY.md`: modelo de ameaças, controles, riscos residuais e checklist.
