# YouTube Volume Control on Scroll

**Ajuste o volume do YouTube com a roda do mouse, em qualquer ponto do vídeo.**

![Vídeo com o indicador de volume em 65% no canto superior direito](imagens/indicador.png)

### [⬇️ Instalar ou atualizar](https://raw.githubusercontent.com/AlexLucs/YTVControl/main/youtube-volume.user.js)

[Instalação](#instalação) · [Como usar](#como-usar) · [Configurações](#configurações) · [Privacidade](#privacidade) · [Se algo não funcionar](#se-algo-não-funcionar)

## Para que serve

O controle de volume do YouTube é pequeno e exige mirar o ponteiro nele. Com este script, basta rolar a roda do mouse sobre o vídeo:

- 🔊 **Volume à mão:** role para cima ou para baixo e veja o percentual na tela.
- 👀 **Volume sempre à vista:** mova o mouse sobre o vídeo para ver o volume atual.
- 🎚️ **Do seu jeito:** escolha quanto o volume muda a cada passo e como o indicador aparece.
- ▶️ **Volume padrão opcional:** comece todo vídeo no volume que preferir.
- 🖥️ **Tela cheia:** a roda continua navegando pela grade "Mais vídeos" quando ela está aberta.
- 🖱️ **Mouse ou touchpad:** funciona com os dois.

## Instalação

1. Instale o Violentmonkey no [Firefox](https://addons.mozilla.org/firefox/addon/violentmonkey/) ou no [Chrome](https://chrome.google.com/webstore/detail/violent-monkey/jinjaccalgkegednnccohejagnlnfdag). São as combinações em que o script é testado.
2. Abra o [endereço de instalação](https://raw.githubusercontent.com/AlexLucs/YTVControl/main/youtube-volume.user.js) e confirme na tela do Violentmonkey.
3. Recarregue as páginas do YouTube que já estavam abertas.

**No Chrome, falta uma permissão:** clique com o botão direito no ícone do Violentmonkey, escolha **Gerenciar extensão** e ligue **Permitir scripts de usuário** (Allow User Scripts). Sem ela, o script não funciona. Em versões anteriores à 138, ligue o **Modo do desenvolvedor** em `chrome://extensions`.

As atualizações chegam pelo próprio Violentmonkey. Para procurar na hora, abra o painel dele e use a opção de verificar atualizações.

## Como usar

Deixe o ponteiro sobre o vídeo e role a roda. Fora dele, a página rola normalmente.

![Três vídeos: rolar para cima aumenta o volume, rolar para baixo diminui e, no mudo, rolar para baixo mantém o mudo](imagens/roda.png)

**Em tela cheia**, a roda acompanha a grade "Mais vídeos":

![Com a grade fechada a roda muda o volume; com a grade aberta ela passa pelos vídeos](imagens/tela-cheia.png)

**Nos Shorts**, a roda sobre o vídeo muda o volume, que aparece no centro do topo para não cobrir os botões do YouTube. Para passar ao próximo, use `↑` e `↓`, os botões laterais ou role fora do vídeo.

**Onde funciona:** vídeos, transmissões ao vivo, Shorts, clipes, miniplayer e trailer dos canais, em `www.youtube.com` e `m.youtube.com`.

## Configurações

### Como abrir

Use a forma que preferir:

![Três formas: o botão no canto do vídeo, as teclas Alt e V ou o menu do Violentmonkey](imagens/abrir-configuracoes.png)

O botão aparece com o volume atual quando você move o mouse sobre o vídeo, e os dois somem sozinhos. Eles não aparecem em vídeos muito pequenos, como o miniplayer. Nas configurações, você pode desligar cada um e mudar o tamanho e o canto. A escolha do canto não vale nos Shorts.

### O que cada opção faz

![Painel de configurações com as nove opções numeradas e explicadas](imagens/configuracoes.png)

Clique em **Salvar** para aplicar. **Restaurar** volta aos valores padrão.

### Digitar um valor exato

![Clique no número, digite o valor e aperte Enter](imagens/valor-exato.png)

| Opção | Padrão | Limites |
|---|---:|---:|
| Incremento por rolagem | 5% | 1 a 50% |
| Volume padrão | 20% | 0 a 100% |
| Duração do indicador | 1000 ms | 250 a 3000 ms |
| Tamanho do indicador | 36 px | 14 a 96 px |
| Tamanho (ao passar o mouse) | 18 px | 12 a 40 px |

O volume padrão não apaga a sua preferência: ao desligar a opção, volta a valer o volume que o YouTube já guardava.

## Privacidade

- O script não coleta nem envia dados e não faz acessos à rede.
- Suas configurações ficam no Violentmonkey, e o volume, no próprio navegador.

## Se algo não funcionar

| Problema | O que fazer |
|---|---|
| A roda não muda o volume | Recarregue a página e confira se o script está ativo no Violentmonkey. No Chrome, confira também a [permissão](#instalação) |
| O volume volta sozinho a outro valor | Veja se o "Volume padrão automático" está ligado e se outra extensão controla o volume do YouTube |
| A página rola em vez de mudar o volume | Deixe o ponteiro sobre o vídeo, sem segurar Ctrl, Shift ou Alt |
| A roda navega pelos vídeos em tela cheia | Feche a grade "Mais vídeos" |
| As configurações pedem para recarregar a página | O script foi atualizado com a página aberta; recarregue para usar a versão nova |
| O volume não muda sobre uma miniatura | É o esperado: as prévias não são controladas |

Se continuar, [relate o problema](https://github.com/AlexLucs/YTVControl/issues) com a versão do script, o navegador e o tipo de página. As mensagens são públicas: não inclua dados pessoais.

---

Imagens feitas com o script real sobre um vídeo simulado; o menu do Violentmonkey e a grade de vídeos são ilustrações. Projeto independente, sem vínculo com o YouTube. Licença MIT.
