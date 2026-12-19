# Locadora Rebobina 2000 📼

Jogo multiplayer online 3D em primeira pessoa com temática nostálgica de locadora de DVD/VHS dos anos 90/2000.

## Como executar

No terminal (PowerShell), dentro desta pasta:

```powershell
& "C:\Program Files\nodejs\node.exe" server/index.js
```

Depois abra no navegador: **http://localhost:3000** (ou o IP local da sua rede para jogar com amigos pelo celular/PC na mesma rede Wi-Fi).

## Recursos implementados

- **Início na residência**: Todos os jogadores nascem juntos na mesma sala de casa anos 90/2000 (piso cerâmico, TV de tubo CRT ligada e sofá) e saem direto para a vila labiríntica.
- **Vila labiríntica urbana (sem jardins/flores)**: Ruas estreitas de asfalto, casas de tijolo e reboco, portões de ferro fechados, postes de vapor de sódio e becos sem saída embaralhados a cada rodada.
- **Destino — Locadora Rebobina 2000**: Fachada neon, prateleiras de DVDs no interior, porta de vidro articulada e áudio espacial (Web Audio API) que fica mais nítido conforme você se aproxima.
- **Áudio ambiente retrô**: Synth tenso/abafado com notas estéreos aleatórias para criar sensação de desorientação nos becos.
- **Controles Mobile + PC**:
  - Analógico virtual em formato de **bola externa com mini bola rolante dentro** (arraste mais longe para acelerar; solte para retornar ao centro).
  - Arraste no lado direito da tela para girar a câmera.
  - PC: `WASD` / setas, mouse (duplo clique trava o cursor), `E`/`Espaço` abre a porta da locadora, `F`/`Q`/`Shift` ativa o bônus.
- **23 Presentes finitos (exatamente 5 segundos cada)**:
  - `9` **Tênis Rápido** (aumento de velocidade)
  - `7` **Setas Indicativas** (setas secretas até a locadora visíveis **apenas para quem ativou**)
  - `5` **Carona Automática** (direção automática pelo menor caminho)
  - `2` **Pause Geral** (congela todos os outros jogadores com tela `|| PAUSE` estilo VHS)
- **Transparência total**: Servidor autoritativo (`Node.js + Socket.io`) valida coleta, estoque, `Pause Geral` e ordem de chegada, emitindo avisos globais e mantendo o placar fixo de estoque no canto da tela.
- **Chegada, Confetes, Pódio e Loop**: Confetes ao abrir a porta, pódio dos 3 primeiros com prateleira de 3 filmes paródias nostálgicos (1º escolhe primeiro, 2º escolhe entre 2, 3º fica com o último) e nova rodada automática com outro labirinto.
- **Modo prática com Bots**: Clique em **"CORRER COM 2 BOTS"** no lobby (ou **`+ BOT`** no topo) para testar/jogar mesmo sozinho.
