# Papi Finanças

O caos tem gerente. Finanças pessoais com lançamento por conversa, tetos por categoria,
contas que repetem todo mês e análises. Next.js 15, React 19, Tailwind 4 e Firebase (opcional).

## Rodar

```bash
npm install
npx next dev -p 3100
```

Abra http://localhost:3100. Sem `.env.local`, o app entra em **modo local**: os dados ficam
só no navegador e há dados de exemplo para testar.

Para login e nuvem, copie `.env.example` para `.env.local`, preencha as variáveis do Firebase,
publique `firestore.rules` e reinicie. Dados locais não são migrados.

`GEMINI_API_KEY` é opcional: só transcreve áudio em navegadores sem reconhecimento de voz.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm test` | Testes de parser, finanças e conversa |
| `npm run typecheck` | Tipos |
| `npm run lint` | ESLint |
| `npm run build` | Build de produção |

## Onde fica o quê

- `src/lib/store`: persistência (Firestore e local, mesma interface)
- `src/lib/transactions.ts`, `recurrences.ts`, `settings.ts`: regras de negócio
- `src/lib/finance.ts`: cálculos (resumo, gasto por dia, caosômetro, séries)
- `src/lib/naturalParser.ts` e `conversationEngine.ts`: o que o Papi entende e responde
- `src/lib/papiVoice.ts`: a voz do Papi (baiano, ácido, sem caricatura). As regras de
  como ele fala estão no topo do arquivo
- `src/app/globals.css`: cores e componentes da marca
