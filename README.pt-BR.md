<p align="center"><img src="assets/kanbanMD.svg" width="96" alt="Logo do kanbanMD: três barras verticais entre colchetes, como um quadro minúsculo de três colunas"></p>

# kanbanMD

[English](README.md) · **Português**

Quadro Kanban para Windows em cima de um arquivo Markdown. O `.md` é a fonte de verdade: o que você muda no app vai para o arquivo, e o que muda no arquivo (Obsidian, VS Code, Bloco de notas) aparece no app.

![Janela do kanbanMD no tema claro, com um quadro de três colunas. A fazer tem 4 cards: Planejar a viagem de férias, com checklist em 0 de 3, Revisar a proposta do cliente, Ler Shape Up e Trocar o filtro de água. Fazendo tem 2 cards: Relatório mensal de métricas, com checklist em 2 de 3 e uma nota, e Curso de Python avançado, em 1 de 2. Feito tem 3 cards, cada um com a caixa marcada e o título riscado. Cada card mostra tags coloridas como #trabalho, #pessoal e #estudo. No topo há uma barra de filtro por tag e, embaixo, uma barra de atalhos de teclado.](assets/screenshot-light.png)

Tem também os temas escuro e ASCII, que imita um monitor antigo de fósforo verde:

![O mesmo quadro no tema ASCII: texto verde em fonte monoespaçada sobre fundo preto, com bordas tracejadas como num terminal antigo. Os títulos das colunas aparecem como == A FAZER ==, == FAZENDO == e == FEITO ==, cards abertos começam com [ ], concluídos com [x], e as tags ficam entre sinais de menor e maior. O nome do arquivo aparece como um prompt C:\\> com cursor piscando.](assets/screenshot-ascii.png)

E o tema Caderno, que parece escrito e desenhado à mão sobre papel quadriculado:

![O mesmo quadro no tema Caderno: uma folha creme com quadriculado azul-claro, texto em letra manuscrita e cards contornados em tinta escura com bordas levemente tortas, como desenhadas à mão, cada um um pouco inclinado. As tags parecem traços de marca-texto na cor de cada tag, os títulos das colunas têm um sublinhado ondulado azul, e os cards em Feito têm um check de caneta azul e o título riscado em azul.](assets/screenshot-notebook.png)

Para usar como widget, o modo mini mostra só uma ou duas colunas que você escolhe, numa janela estreita, lado a lado ou empilhadas uma sobre a outra, na ordem que você definir. Junto com a opção **Sempre no topo** (o botão de alfinete), a janela fica por cima das outras e o quadro continua à vista enquanto você trabalha. O atalho global `Ctrl+Alt+K` mostra e esconde o app de qualquer lugar.

<p align="center"><img src="assets/screenshot-mini.png" width="360" alt="kanbanMD no modo mini: uma janela estreita, com cerca de um terço da largura normal, mostrando só duas colunas empilhadas uma sobre a outra: Fazendo em cima, com seus 2 cards, e A fazer embaixo, com 4 cards, que continuam além da borda inferior. Na barra de título, os botões de modo mini e de Sempre no topo (o alfinete) aparecem destacados, indicando que estão ligados. A barra de atalhos quebra em três linhas embaixo."></p>

## Baixar

Pegue o `.zip` da versão mais recente em [Releases](https://github.com/pedrozavitoski/kanbanMD/releases/latest), extraia a pasta onde quiser (por exemplo `%LOCALAPPDATA%\Programs\kanbanMD`) e abra `kanbanMD.exe`. Não precisa instalar Python.

O executável não tem assinatura digital, então na primeira vez o Windows pode mostrar "O Windows protegeu o computador". Clique em **Mais informações** e depois em **Executar assim mesmo**.

Se você mover a pasta depois de ligar "Iniciar com o Windows", abra o app uma vez no lugar novo e ele atualiza a entrada de inicialização sozinho.

## Publicar uma versão

Uma tag `v*` dispara o GitHub Actions (`.github/workflows/release.yml`), que roda os testes, gera o `.exe` e cria a Release com o `.zip`:

```powershell
git tag v0.2.0
git push origin v0.2.0
```

## Rodar

```powershell
.venv\Scripts\python app.py            # janela normal
.venv\Scripts\python app.py --hidden   # começa escondido na bandeja
.venv\Scripts\python app.py --debug    # abre o DevTools do WebView2
```

Primeira vez: `python -m venv .venv` e `.venv\Scripts\pip install -r requirements-dev.txt`.

## Gerar o .exe

```powershell
.\build.ps1
```

Sai em `dist\kanbanMD\kanbanMD.exe`. Copie a pasta para onde quiser (ex.: `%LOCALAPPDATA%\Programs\kanbanMD`).

## Formato do arquivo

Compatível com o plugin Kanban do Obsidian:

```md
---

kanban-plugin: board
kanbanmd-lanes: [trabalho, pessoal]

---

## A fazer

- [ ] Preparar apresentação #trabalho #urgente
	Nota livre do card
	- [ ] Subtarefa
	- [x] Subtarefa feita

## Feito

**Complete**
- [x] Card concluído
```

- `## Nome` é coluna; `- [ ]` é card; linhas indentadas com tab são a nota e a checklist do card.
- `#tag` no título vira chip colorido e filtro. Cores opcionais: `kanbanmd-tag-colors: {trabalho: "#3b82f6"}`.
- Raias (swimlanes): por padrão, cada tag dos cards visíveis vira uma raia, e um card com várias tags fica na raia da primeira. Para usar só algumas tags, liste-as em `kanbanmd-lanes` (ou no menu). Mover um card de raia troca essa tag e mantém as outras.
- `**Complete**` marca a coluna de concluídos: marcar um card leva ele para lá. Sem ele, a última coluna funciona como a de concluídos (opção no menu).

## Idioma

O app vem em português e inglês e segue o idioma do Windows. Para trocar, use **Idioma** no menu (⋯) ou no ícone da bandeja. Quadros novos nascem com as colunas no idioma escolhido; quadros existentes não são alterados.

## Atalhos

| Tecla | Ação |
|---|---|
| `Ctrl+Alt+K` | mostrar/esconder (global) |
| `N` | novo card |
| `/` | buscar (texto ou `#tag`) |
| setas, `Enter`, `Esc` | navegar, abrir, fechar |
| `X` | concluir o card selecionado |
| `Delete` duas vezes | excluir o card selecionado |
| `Ctrl+←/→` | mover card de coluna |
| `Ctrl+↑/↓` | reordenar |

## Desenvolvimento

- `pytest` testa o parser (round-trip, validação, correção) e confere se os arquivos de tradução têm as mesmas chaves.
- `python devserver.py` serve a UI em `http://localhost:8765/?dev=1` com a API Python real por HTTP, para depurar no navegador. Usa uma pasta de config temporária.
- Configurações do app: `%APPDATA%\kanbanMD\config.json`.

## Traduções

Os textos ficam em `ui/locales/<idioma>.json`, no formato JSON v4 do i18next (chaves aninhadas, `{{variavel}}` e plurais com `_one`/`_other`). A interface e o Python leem os mesmos arquivos. Para adicionar um idioma, copie `en.json` para `<código>.json`, traduza os valores e inclua o código em `SUPPORTED` em `kanban/i18n.py` (e na lista de idiomas do menu em `ui/app.js` e da bandeja em `kanban/tray.py`). Como o formato é o do i18next, os arquivos funcionam direto em ferramentas como Weblate ou Crowdin.
