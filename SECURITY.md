# Revisão de segurança

Esta revisão descreve os controles implementados no código e seus limites. O código da extensão roda localmente no Chrome e não há backend, analytics, telemetria ou envio de dados a um servidor próprio. **A extensão não é offline:** prévias e downloads requisitados pelo usuário conectam diretamente aos hosts das imagens.

## Modelo de ameaças e controles

| Ameaça | Controle | Evidência |
|---|---|---|
| Página maliciosa fornece URLs, atributos ou dimensões adulterados | Valores são limitados e validados; a interface usa APIs DOM e `textContent`, sem inserir HTML da página. | `popup.js`: `collectImages`, `scan`, `render`; `shared.js`: `validateImageUrl` |
| Página causa varredura excessiva | Varredura limitada a 10.000 elementos e 1.000 candidatos, com yield a cada 200 nós; `srcset`, CSS e SVG têm limites próprios. | `popup.js`: `collectImages`, `boundedSvg` |
| Imagem HTML disfarçada de imagem | A extensão identifica assinaturas binárias antes de salvar e limita bytes por arquivo e por lote. | `shared.js`: `detectImageType`; `popup.js`: `downloadSelected` |
| SVG contém scripts ou referências externas | A prévia usa `<img>`, nunca SVG inline na interface; download exige confirmação. O arquivo original não é sanitizado. | `popup.js`: `render`, `loadPreview`, `downloadSelected` |
| Nome contém traversal ou caracteres inválidos | Nome sanitizado, extensão escolhida pelo tipo detectado e conflito tratado com `uniquify`. | `shared.js`: `safeFilename`; `popup.js`: `downloadSelected` |
| Outra extensão ou página envia mensagem ao worker | Worker valida ID do remetente, origem da página de extensão e esquema estrito; não há `externally_connectable`. | `service-worker.js`: `onMessage`; `shared.js`: `validateMessage` |
| Host da imagem rastreia a prévia | Pré-vias desligadas por padrão. Ativação global ou por imagem usa CORS anônimo e `no-referrer`; o host ainda vê a conexão, o IP e a URL solicitada. | `popup.js`: `loadPreview`, `activatePreviews` |
| Cookies ou referrer vazam no download | `fetch` usa `credentials: 'omit'` e `referrerPolicy: 'no-referrer'`; redirecionamentos para outra origem ou downgrade HTTPS→HTTP são rejeitados. | `popup.js`: `downloadSelected` |
| Extensão acessa sites sem ação do usuário | Coletor só é injetado após clique em **Analisar aba**. Host externo só é solicitado para imagens selecionadas. | `manifest.json`; `popup.js`: `scan`, `downloadSelected` |
| Host opcional permanece autorizado após interrupção | A extensão tenta remover os hosts recém-concedidos ao fim do lote. Se popup/navegador for encerrado antes da limpeza, o usuário deve revogar em `chrome://extensions` → **Detalhes** → **Acesso ao site**. | `popup.js`: `downloadSelected`; `README.md` |

## Fluxo de rede e privacidade

- A varredura lê o DOM localmente. Ela não envia a lista de imagens a um servidor próprio.
- Nenhuma prévia remota carrega até o usuário ativar **Ativar prévias** ou clicar em **Ver prévia**. CORS anônimo omite credenciais; `no-referrer` impede o envio da URL da página como referrer. O servidor da imagem ainda pode observar IP, horário e URL requisitada, inclusive query strings.
- Download só ocorre para imagens selecionadas. As requisições usam `credentials: 'omit'` e `no-referrer`; imagens que dependem de autenticação por cookie não serão baixadas.
- Para fetch cross-origin, o Chrome pede permissões opcionais para os hosts selecionados. O manifesto declara padrões opcionais HTTP(S), que não são concedidos na instalação; a extensão pede padrões de host específicos no fluxo do usuário e tenta removê-los ao final. Veja a [documentação de permissões opcionais do Chrome](https://developer.chrome.com/docs/extensions/reference/api/permissions) e a [documentação de requisições cross-origin](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests).
- HTTP permite que intermediários alterem o conteúdo em trânsito e é sinalizado na interface. Preferir HTTPS.
- Não há histórico, analytics, armazenamento persistente de URLs ou código remoto. Em modo anônimo não há persistência da extensão; o Chrome pode exigir que o usuário a habilite para essa janela.

## Riscos residuais e limites

- Hosts de prévia veem conexões quando o usuário opta por carregar miniaturas. CORS pode impedir a exibição.
- Hosts cross-origin podem ser recusados pelo usuário, por política corporativa ou pelo Chrome; nesse caso, o download falha sem enviar cookies.
- Se popup/navegador fechar antes da limpeza, permissões opcionais recém-concedidas podem permanecer. Verifique o acesso ao site da extensão no Chrome.
- URLs `blob:` são vinculadas à origem da página analisada, mas a leitura de blobs no popup e o download por URL temporária dependem do comportamento do Chrome.
- A detecção de tipo verifica assinaturas iniciais, não decodifica completamente nem prova que o arquivo inteiro é uma imagem. SVG é texto, não é sanitizado, e permanece conteúdo ativo ao salvar.
- Arquivos têm limite de 50 MiB e lotes de 100 MiB. A varredura processa no máximo 10.000 elementos e 1.000 candidatos.

## Checklist dos requisitos de segurança

| # | Requisito | Estado e evidência |
|---:|---|---|
| 1 | Manifest V3 | Atendido — `manifest.json` |
| 2 | Menor privilégio e justificativa | Parcial — permissões obrigatórias são restritas; padrões opcionais HTTP(S) são amplos na declaração, mas só hosts de itens selecionados são solicitados em runtime e removidos ao final do lote |
| 3 | Injeção somente após clique | Atendido — `popup.js:scan` |
| 4 | Sem `web_accessible_resources` | Atendido — ausente em `manifest.json` |
| 5 | Sem código remoto | Atendido — scripts e estilos locais; imagens são recursos de rede explicitamente requisitados |
| 6 | Sem dependências de terceiros | Atendido — JavaScript puro |
| 7 | Sem `eval`, HTML dinâmico inseguro ou `document.write` | Atendido — DOM seguro e `textContent` |
| 8 | CSP estrita | Atendido — `manifest.json` |
| 9 | Dados da página tratados como não confiáveis | Atendido — limites, validação e saída textual |
| 10 | Mensagens do worker validadas | Atendido — remetente, chaves, tipos e limites |
| 11 | Sem mensagens externas | Atendido — sem `externally_connectable`; valida remetente |
| 12 | Esquemas permitidos | Atendido — HTTP(S), `data:image/*` e blob da origem da página; worker confere a URL da página |
| 13 | URL validada com `URL` | Atendido — `shared.js:validateImageUrl` |
| 14 | Download sem cookies/referrer | Atendido — `fetch` com `omit`/`no-referrer`, host opcional para cross-origin; redirecionamentos inseguros rejeitados |
| 15 | Tipo verificado por assinatura | Parcial — valida bytes iniciais, mas não faz decodificação estrutural completa |
| 16 | Limites por arquivo/lote e confirmação | Atendido — 50 MiB por arquivo, 100 MiB por lote, máximo 200 itens e confirmação acima de 25 |
| 17 | Nome seguro e extensão forçada | Atendido — `shared.js:safeFilename` |
| 18 | Sem sobrescrita | Atendido — `conflictAction: 'uniquify'` |
| 19 | SVG alertado e exibido com segurança | Parcial — prévia via `<img>` e confirmação; original não é sanitizado |
| 20 | Shadow DOM fechado para UI injetada | N/A — nenhuma UI é injetada |
| 21 | UI principal no popup | Atendido — `popup.html` |
| 22 | Sem telemetria/rastreamento próprio | Atendido — sem analytics/backend; prévias e downloads conectam ao host da imagem após ação do usuário |
| 23 | Sem histórico de páginas/imagens | Atendido — URLs não são persistidas |
| 24 | Modo anônimo sem persistência | Atendido — sem armazenamento persistente; usuário pode precisar habilitar extensão no modo anônimo |
| 25 | Erros genéricos e sem logs de URLs | Atendido — erros genéricos na interface; sem logs de URLs completas |
| 26 | Timeout e cancelamento | Atendido — timeout de 20 s para fetch/stream e botão de cancelamento do lote |
| 27 | Varredura limitada e em lotes | Atendido — limites de elementos/candidatos e yield a cada 200 elementos |
