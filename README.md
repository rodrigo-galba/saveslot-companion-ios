# SaveSlot Companion (iOS)

Cliente móvel nativo em **Capacitor (iOS)** focado exclusivamente na **Sessão de Jogo** do SaveSlot, conectando-se ao seu próprio servidor SaveSlot via HTTPS.

## Recursos (v1)
- **Tela sempre acesa (`KeepAwake`):** evita que o iPhone bloqueie durante a sessão ativa e a leitura de respostas em áudio.
- **Microfone nativo (`VoiceRecorder` / `AVAudioSession`):** gravação de voz estável sem os travamentos do Safari após o aparelho entrar em repouso.
- **Push-to-Talk para uma mão:** botão grande no polegar com feedback tátil (`Haptics`) + botão rápido para interromper a fala.
- **Leitura automática via Piper TTS** com seletor de voz e velocidade.
- **Ciclo completo da sessão:** retomar sessão ativa, iniciar nova sessão (com Modo Guiado e meta de tempo), cronômetro ao vivo, pausar/retomar, histórico recente do chat e encerramento com resumo IA salvo na timeline.

## Segurança e Privacidade
Este repositório contém **apenas o cliente fino**:
- Nenhuma URL de servidor, credencial, token ou dado de jogo é armazenado no código ou nos binários.
- Na primeira abertura, você informa a URL do seu servidor SaveSlot e faz login normalmente.

## Como gerar o `.ipa` grátis no GitHub Actions (sem Mac)
1. Publique esta pasta em um **repositório público** no GitHub.
2. Abra a aba **Actions → Build iOS Companion (.ipa) → Run workflow** (ou crie uma tag `ios-v0.1.0`).
3. O runner `macos-latest` compila o projeto com Xcode e gera o artefato `SaveSlot-Companion-iOS-unsigned.ipa` junto com o checksum `SHA-1`.

## Como instalar no iPhone (sem conta Apple Developer)
- **SideStore (recomendado):** instale o `.ipa` direto no iPhone e renove a assinatura de 7 dias pelo Wi-Fi.
- **Sideloadly:** instale o `.ipa` via cabo USB usando seu Apple ID gratuito.
