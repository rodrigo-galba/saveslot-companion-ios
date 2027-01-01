# SaveSlot Companion iOS — Plano da v1 (Base para Repositório Público)

> **Pasta local de base:** `companion-ios/`
> **Destino futuro:** repositório público independente no GitHub (ex.: `saveslot-companion-ios`), para builds 100% gratuitos no GitHub Actions (`macos-latest`).

---

## 1. Objetivo da v1 Relevante

Entregar um app nativo iOS focado exclusivamente na **Sessão de Jogo** do SaveSlot, resolvendo as limitações práticas do Safari/PWA no iPhone:

1. **Tela sempre acesa durante a sessão e leitura de áudio** (`KeepAwake` nativo).
2. **Microfone confiável após bloqueio/repouso da tela** (sessão de áudio nativa `AVAudioSession`, sem travar o `AudioContext` do navegador).
3. **Leitura automática de respostas via Piper TTS** sem bloqueio de autoplay do Safari.
4. **Fluxo enxuto com uma mão (polegar):** botão grande de **Push-to-Talk**, botão de parar fala, histórico recente da conversa, cronômetro ao vivo, pausar/retomar e encerrar sessão com resumo IA.

O restante do SaveSlot (coleção, exploração, detonados, glossário, analytics) continua na aplicação web.

---

## 2. Restrições Obrigatórias de Repositório Público (Segurança & Privacidade)

Como o código e o histórico Git deste diretório serão publicados em um **repositório público**, estas regras são **inegociáveis**:

### O que NUNCA pode entrar nesta pasta / repositório
- **Endereços pessoais ou privados:** nunca incluir domínios Tailscale (`*.ts.net`), IPs locais reais ou URLs de produção no código, testes, comentários ou prints. A URL do servidor é sempre digitada pelo usuário na tela de login e salva apenas no aparelho.
- **Credenciais e tokens:** nenhuma senha, cookie, JWT, API key ou usuário pessoal.
- **Certificados e assinatura Apple:** nenhum `.p12`, `.mobileprovision`, `.p8`, `.cer`, `.key` ou `ExportOptions.plist` com Team ID pessoal (já bloqueados no `.gitignore`).
- **Propriedade do backend privado:** nenhum código Python do backend, prompts de IA, banco de dados, schemas internos ou dados do diário do jogador. O Companion é estritamente um **cliente HTTP/SSE genérico** da API do SaveSlot.
- **Histórico do repo privado:** ao publicar no GitHub, **nunca** fazer `git push` a partir do repositório `diario-de-games`. Criar um `git init` limpo apenas com o conteúdo de `companion-ios/` para garantir zero vazamento de histórico.

### Regras de higiene no CI público
- **Segredos apenas via GitHub Actions Secrets** (quando/se houver assinatura TestFlight no futuro); jamais imprimir variáveis de ambiente em logs.
- **Checklist pré-publish automático:** antes da publicação, rodar busca por strings sensíveis (`tail`, `.ts.net`, `192.168.`, nomes pessoais, tokens) dentro de `companion-ios/`.
- **Artefatos públicos (`.ipa`):** como qualquer pessoa pode baixar o `.ipa` de um repo público, o binário **não** pode conter configuração pessoal embutida — sem login válido no servidor privado do usuário, o app não acessa nada.

---

## 3. Stack & Arquitetura Técnica

### Stack escolhida: **Capacitor (iOS)** + UI mobile-first derivada de `desktop/ui/`
- **Por que Capacitor (e não Tauri v2 iOS) para a v1:**
  - Compilação em CI remoto (`macos-latest`) muito mais simples e previsível (Node + `xcodebuild`, sem cross-compile Rust `aarch64-apple-ios`).
  - Plugins nativos maduros e prontos para os 3 problemas centrais do iPhone.
  - Mantém HTML/CSS/JS puro e leve (mesma linguagem do `desktop/ui/`).

### Plugins nativos essenciais (v1)
| Necessidade | Plugin / Recurso iOS | Papel |
|---|---|---|
| Tela acesa | `@capacitor-community/keep-awake` | Impede o iPhone de apagar a tela durante sessão ativa e fala do Piper |
| Gravação de voz | `capacitor-voice-recorder` (ou plugin Swift leve sobre `AVAudioSession`) | Captura áudio nativo (`AAC/M4A` ou `WAV`) com categoria `.playAndRecord` + `.defaultToSpeaker`, imune ao bug do Safari pós-repouso |
| Preferências locais | `@capacitor/preferences` | Salva localmente no iPhone apenas `server_url`, preferência de voz Piper e auto-leitura |
| Feedback tátil | `@capacitor/haptics` | Vibração curta ao iniciar/soltar Push-to-Talk |
| Rede/Cookies em WKWebView | `CapacitorHttp` (nativo) + avaliação de header auth | Evita bloqueio de cookies cross-origin (`capacitor://localhost` → `https://servidor`) no `WKWebView` |

### Permissão iOS obrigatória (`Info.plist`)
- `NSMicrophoneUsageDescription`: *"Usado para enviar perguntas por voz ao Copiloto durante sua sessão de jogo."*
- `NSLocalNetworkUsageDescription` *(opcional, útil para rede local/Tailscale)*.
- `UIBackgroundModes: audio` *(opcional na v1.1 se quiser manter leitura TTS com tela apagada)*.

### Contrato com a API do SaveSlot (já existente no backend)
O app consome exclusivamente os endpoints já usados pelo Companion Desktop:
- `POST /api/auth/login` · `GET /api/auth/me`
- `GET /api/games`
- `GET /api/sessions/active` · `POST /api/sessions/start` · `POST /api/sessions/{id}/pause` · `POST /api/sessions/{id}/resume` · `POST /api/sessions/{id}/summarize` · `POST /api/sessions/{id}/finish`
- `GET /api/chat/history` · `POST /api/chat/stream` (SSE)
- `POST /api/audio/transcribe` (Whisper) · `GET /api/audio/voices` · `POST /api/audio/speak` (Piper TTS)

> **Ponto de atenção técnico (pré-requisito no backend privado):**
> No `WKWebView` do iOS, chamadas `fetch()` para outro domínio sofrem restrições de cookie (`SameSite`/CORS) e `EventSource`/streaming SSE pode precisar de autenticação por header (`Authorization: Bearer <token>` ou token de sessão). Antes de finalizar a v1, validar se o backend aceita o header de sessão além do cookie `HttpOnly` (mudança pequena e isolada no backend privado).

---

## 4. Pipeline de Build no GitHub Actions (`macos-latest` — Custo US$ 0)

Workflow `.github/workflows/ios-build.yml` no repositório público:
- **Gatilhos:** apenas `workflow_dispatch` (manual) e tags `ios-v*` (nunca em todo `git push`).
- **Runner:** `macos-latest` (Apple Silicon com Xcode pré-instalado — gratuito em repo público).
- **Etapas do job:**
  1. `actions/checkout@v4`
  2. `actions/setup-node@v4` + `npm ci`
  3. `npx cap sync ios`
  4. `xcodebuild -workspace ios/App/App.xcworkspace -scheme App -configuration Release -sdk iphoneos CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build`
  5. Empacotar `App.app` em `Payload/` → gerar `SaveSlot-Companion-iOS-unsigned.ipa` + calcular `SHA-1`.
  6. Publicar `.ipa` + `SHA-1` como Artifact do workflow (e anexar ao GitHub Release em tags `ios-v*`).
- **Trilha futura (opcional):** adicionar passo condicional de assinatura + upload para **TestFlight** caso haja conta Apple Developer paga (100% via GitHub Secrets).

---

## 5. Instalação no iPhone (Sem Mac)

Para a v1 sem conta Apple Developer paga:
- **SideStore** *(recomendado)*: instala o `.ipa` diretamente no iPhone e renova a assinatura de 7 dias pelo próprio Wi-Fi (sem precisar ligar no PC toda semana após a configuração inicial).
- **Sideloadly** *(alternativa)*: instala o `.ipa` via cabo USB a partir de Windows/macOS.

---

## 6. Fases de Execução

| Fase | Entregável | Critério de Pronto |
|---|---|---|
| **Fase 0 — Preparação (atual)** | Pasta `companion-ios/` com `.gitignore` restritivo e este `PLAN.md` | Restrições de repo público definidas e aprovadas |
| **Fase 1 — Compatibilidade iOS no Backend** | Validar CORS + autenticação por header (para `WKWebView`/SSE) e formato de áudio M4A/AAC no `/api/audio/transcribe` (Whisper/ffmpeg) | Login, SSE e transcrição testados fora de cookie de browser |
| **Fase 2 — Scaffold Capacitor + UI Mobile** | `package.json`, `capacitor.config.ts`, `www/` (UI adaptada do `desktop/ui/` para tela touch), `KeepAwake`, gravação nativa e Piper TTS | App funcional no preview web local e sincronizado (`npx cap sync ios`) |
| **Fase 3 — Publicação do Repo Público + CI** | Novo repo público no GitHub (git init limpo a partir de `companion-ios/`) + `.github/workflows/ios-build.yml` | Workflow `macos-latest` gera `SaveSlot-Companion-iOS-unsigned.ipa` verde |
| **Fase 4 — Validação Real no iPhone** | Instalação via SideStore/Sideloadly no iPhone conectado ao Tailscale | Sessão ativa, PTT pós-repouso, tela acesa e Piper TTS validados no aparelho |

---

## 7. Como Extrair para o Repositório Público (Quando Estiver Pronto)

```bash
# 1. Copie apenas a pasta companion-ios para um diretório limpo fora do repo privado
cp -r /caminho/para/diario-de-games/companion-ios ~/saveslot-companion-ios
cd ~/saveslot-companion-ios

# 2. Auditoria rápida de privacidade (deve retornar vazio)
grep -rnE "tail[0-9a-z]+\.ts\.net|192\.168\.|100\.[0-9]+\." .

# 3. Inicialize um histórico Git novo e limpo (zero histórico do repo privado)
git init -b main
git add .
git commit -m "feat: initial SaveSlot Companion iOS scaffold"
git remote add origin https://github.com/<seu-usuario>/saveslot-companion-ios.git
git push -u origin main
```
