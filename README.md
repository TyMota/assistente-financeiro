# Papi Finanças

> O caos tem gerente. Um assistente de finanças pessoais para registrar movimentações por conversa, acompanhar contas, organizar limites e recorrências e entender para onde o dinheiro está indo.

O **Papi Finanças** é uma aplicação web construída com Next.js, React, TypeScript e Firebase. Seu diferencial é o assistente Papi: o usuário pode descrever movimentações em linguagem natural e receber respostas sobre sua vida financeira, sem depender exclusivamente de formulários tradicionais.

## Visão geral

O projeto oferece dois modos de utilização:

- **Modo local:** funciona sem configuração do Firebase. Os dados ficam armazenados no navegador utilizado e há dados de exemplo para conhecer a aplicação.
- **Modo com Firebase:** permite autenticação e persistência dos dados na nuvem, associados à conta do usuário.

> **Atenção:** os dados criados no modo local não são migrados automaticamente para o Firebase. Limpar os dados do navegador pode apagar os registros locais.

## Funcionalidades

### Assistente financeiro Papi

- Registro de receitas e despesas a partir de mensagens em linguagem natural.
- Identificação de valor, tipo, categoria, data e descrição da movimentação.
- Suporte a mais de uma movimentação na mesma mensagem.
- Conversa para consultar informações financeiras e realizar operações compatíveis com os comandos reconhecidos pelo assistente.
- Tratamento de lançamentos pendentes, pagamentos e recebimentos.
- Respostas com a personalidade e o tom de voz próprios do Papi.

### Entrada por voz

- Reconhecimento de voz pelo navegador, quando disponível.
- Alternativa de gravação e transcrição de áudio pelo Gemini quando configurado.
- A transcrição por Gemini é opcional e depende da variável `GEMINI_API_KEY`.

### Lançamentos

- Cadastro e consulta de receitas e despesas.
- Organização por categoria, data e conta financeira.
- Situação de pagamento: pago ou pendente.
- Edição e visualização de lançamentos.
- Filtros por tipo, situação, categoria e texto.
- Exportação dos lançamentos filtrados para CSV.

### Contas e movimentações entre contas

- Cadastro de contas financeiras com tipo, ícone e saldo inicial.
- Definição de conta padrão.
- Associação de lançamentos e recorrências às respectivas contas.
- Transferências entre contas, com origem e destino.
- Regras para impedir a exclusão de contas que ainda tenham vínculos sem antes transferir suas movimentações para outra conta.

### Planejamento financeiro

- Definição de tetos mensais por categoria de despesa.
- Acompanhamento dos valores utilizados em cada categoria.
- Cadastro e gerenciamento de recorrências mensais.
- Pausa de recorrências e tratamento de meses ignorados.
- Geração das ocorrências previstas, vinculadas à recorrência que as originou.

### Análises

- Resumo mensal de receitas e despesas.
- Comparação com períodos anteriores.
- Evolução mensal e acumulada dos gastos.
- Análise de despesas por categoria.
- Indicadores de saldo e ritmo de gastos.

### Carteira de investimentos

- Cadastro de ações e FIIs negociados na B3, com operações de compra/venda, posição, preço médio e proventos.
- Compras e vendas movimentam a conta escolhida sem aparecer como despesa/receita convencional; o valor das posições integra o patrimônio total.
- Cotações da brapi.dev são identificadas como atrasadas e incluem o horário informado pelo provedor. O app verifica a carteira a cada 30 minutos e não usa cotações com mais de 35 minutos no valor atual.
- A rota usa o endpoint v2 de cotações, mantém a chave no servidor e consulta um ticker por chamada para compatibilidade com o plano gratuito. A resposta fica em cache por ticker por 30 minutos; indisponibilidade e limites são apresentados como cotação indisponível.
- Sem chave, a brapi libera quatro ações para teste e alguns FIIs; para outros tickers, configure `BRAPI_API_KEY` no servidor. O plano gratuito documenta 15.000 chamadas por ciclo e atraso aproximado de 30 minutos; limite agregado pode ser atingido em carteiras grandes ou com muitos usuários. Nenhum plano pago é contratado pelo app.

### Categorias e personalização

- Categorias de receitas e despesas.
- Tipos de conta financeiros.
- Tema claro, escuro ou automático.
- Opção para ocultar valores financeiros na interface.

### Perfil e dados

- Login, criação de conta e recuperação de senha quando o Firebase está configurado.
- Exportação dos lançamentos para CSV.
- Carregamento de dados de exemplo no modo local.
- Limpeza dos dados locais.

## Tecnologias

| Tecnologia | Utilização |
| --- | --- |
| [Next.js 15](https://nextjs.org/) | Framework web e rotas da aplicação |
| [React 19](https://react.dev/) | Interface e componentes |
| [TypeScript](https://www.typescriptlang.org/) | Tipagem estática |
| [Tailwind CSS 4](https://tailwindcss.com/) | Estilização |
| [Firebase Authentication](https://firebase.google.com/docs/auth) | Autenticação de usuários |
| [Cloud Firestore](https://firebase.google.com/docs/firestore) | Persistência dos dados na nuvem |
| [Gemini API](https://ai.google.dev/gemini-api/docs) | Transcrição opcional de áudio |
| [Lucide React](https://lucide.dev/) | Ícones |
| [Vitest](https://vitest.dev/) | Testes automatizados |

## Requisitos

- Node.js compatível com a versão do Next.js utilizada (recomenda-se Node.js 20 ou superior).
- npm.
- Para utilizar autenticação e persistência na nuvem: um projeto Firebase com Authentication e Cloud Firestore configurados.
- Opcionalmente, uma chave da Gemini API para habilitar a transcrição de áudio no servidor.

## Instalação e execução

1. Clone o repositório:

   ```bash
   git clone https://github.com/TyMota/assistente-financeiro.git
   cd assistente-financeiro
   ```

2. Instale as dependências:

   ```bash
   npm install
   ```

3. Inicie o ambiente de desenvolvimento:

   ```bash
   npm run dev
   ```

4. Acesse [http://localhost:3000](http://localhost:3000).

O projeto também pode ser iniciado na porta `3100` com:

```bash
npx next dev -p 3100
```

## Configuração do Firebase

Sem as variáveis do Firebase, a aplicação utiliza o modo local. Para habilitar autenticação e armazenamento na nuvem:

1. Crie um projeto no [Firebase Console](https://console.firebase.google.com/).
2. Habilite o método de autenticação por e-mail e senha no Firebase Authentication.
3. Crie um banco de dados Cloud Firestore.
4. Copie o arquivo de exemplo:

   ```bash
   cp .env.example .env.local
   ```

5. Preencha as variáveis com as credenciais da aplicação Web do Firebase:

   ```env
   NEXT_PUBLIC_FIREBASE_API_KEY=
   NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
   NEXT_PUBLIC_FIREBASE_PROJECT_ID=
   NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
   NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
   NEXT_PUBLIC_FIREBASE_APP_ID=
   ```

6. Publique as regras de segurança do arquivo `firestore.rules` no Firestore.
7. Reinicie o servidor de desenvolvimento.

As variáveis `NEXT_PUBLIC_FIREBASE_*` são configurações públicas do Firebase Web SDK. **Não coloque credenciais administrativas ou chaves privadas nelas.**

### Transcrição de áudio com Gemini (opcional)

Adicione ao `.env.local`:

```env
GEMINI_API_KEY=sua_chave_gemini
BRAPI_API_KEY=sua_chave_brapi
```

Essa variável é utilizada exclusivamente no servidor pela rota `/api/parse-transaction`. A rota valida o acesso quando o Firebase está configurado e aceita arquivos de áudio de até 5 MB nos formatos suportados pelo código.

Sem essa chave, o usuário ainda pode digitar e, quando suportado, utilizar o reconhecimento de voz nativo do navegador. A interpretação do texto da conversa é realizada no cliente pelo mecanismo determinístico do projeto.

### Cotações da carteira

A carteira usa o endpoint v2 de cotações da [brapi.dev](https://brapi.dev/docs) por uma rota autenticada no servidor, sem expor a chave no navegador. A documentação atual descreve suporte a ações e FIIs no endpoint; PETR4, VALE3, MGLU3 e ITUB4 estão disponíveis para teste sem chave. Para outros tickers, configure `BRAPI_API_KEY`. A integração consulta um ticker por solicitação e aplica cache por ticker de 30 minutos, respeitando o limite de uma chamada por requisição no plano gratuito.

A brapi não fornece cotações em tempo real: o plano gratuito informa atraso aproximado de 30 minutos, Startup de 15 minutos e Pro de 5 minutos. A integração rotula os dados como atrasados, mostra horário do provedor e considera indisponíveis cotações com mais de 35 minutos; em falha, o último valor fica preservado para referência, mas não entra nos cálculos atuais. A cota grátis documentada é de 15.000 chamadas por ciclo; como a cota pode ser compartilhada pela chave de servidor, usuários e carteiras grandes podem atingir o limite. Os planos Startup/Pro são pagos. Nenhum serviço pago foi contratado nem chave incluída pelo app. Verifique os termos do provedor para o uso multiusuário e a cobertura de cada ticker.

## Scripts disponíveis

| Comando | Descrição |
| --- | --- |
| `npm run dev` | Inicia o servidor de desenvolvimento |
| `npm run build` | Gera a versão de produção |
| `npm run start` | Inicia o servidor de produção após o build |
| `npm run lint` | Executa o ESLint |
| `npm run typecheck` | Verifica os tipos TypeScript |
| `npm test` | Executa os testes automatizados do projeto |

## Estrutura do projeto

```text
src/
├── app/
│   ├── analises/           # Painel de análises financeiras
│   ├── api/
│   │   └── parse-transaction/ # Endpoint de transcrição de áudio
│   ├── categorias/         # Gerenciamento de categorias
│   ├── contas/             # Contas e transferências
│   ├── lancamentos/        # Listagem, criação e detalhes
│   ├── login/              # Autenticação e entrada local
│   ├── perfil/             # Preferências e dados do usuário
│   └── planejamento/       # Tetos e recorrências
├── components/             # Componentes reutilizáveis da interface
├── contexts/               # Contextos de autenticação, dados, tema e assistente
├── fonts/                  # Fontes locais
└── lib/
    ├── __tests__/          # Testes automatizados
    ├── store/              # Adaptadores de persistência local e Firestore
    ├── conversationEngine.ts
    ├── naturalParser.ts
    ├── finance.ts
    ├── financialAccounts.ts
    ├── recurrences.ts
    ├── transactions.ts
    ├── settings.ts
    └── papiVoice.ts

firestore.rules             # Regras de segurança do Firestore
.env.example                # Modelo das variáveis de ambiente
```

## Organização interna

A aplicação separa a interface, as regras financeiras e a persistência:

- **`src/lib/naturalParser.ts`:** interpreta mensagens e extrai informações de movimentações.
- **`src/lib/conversationEngine.ts`:** coordena as operações e respostas do assistente.
- **`src/lib/papiVoice.ts`:** concentra as regras de linguagem e personalidade do Papi.
- **`src/lib/finance.ts`:** reúne cálculos e indicadores financeiros.
- **`src/lib/transactions.ts`:** operações relacionadas aos lançamentos.
- **`src/lib/financialAccounts.ts`:** gerenciamento de contas e transferências.
- **`src/lib/recurrences.ts`:** regras para recorrências e geração de ocorrências.
- **`src/lib/settings.ts`:** configurações e tetos por categoria.
- **`src/lib/store/`:** define uma interface comum para persistência local e Firestore.
- **`src/contexts/`:** disponibiliza dados e estados compartilhados entre as telas.

## Segurança e dados

- As regras do Firestore organizam os documentos por usuário (`users/{uid}`) e restringem o acesso aos dados ao proprietário autenticado.
- As regras também validam campos e vínculos de lançamentos, recorrências, contas e categorias.
- A chave `GEMINI_API_KEY` deve permanecer no ambiente do servidor e não deve receber o prefixo `NEXT_PUBLIC_`.
- No modo local, os dados permanecem no navegador e não são sincronizados automaticamente com uma conta Firebase.

Antes de publicar em produção, revise as regras do Firestore e as configurações do projeto Firebase para o ambiente utilizado.

## Testes e qualidade

Execute os comandos abaixo para verificar o projeto:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## Contribuição

Contribuições são bem-vindas.

1. Faça um fork do repositório.
2. Crie uma branch para sua alteração:

   ```bash
   git checkout -b feat/minha-funcionalidade
   ```

3. Implemente a alteração e adicione ou atualize os testes pertinentes.
4. Execute os comandos de validação.
5. Envie um Pull Request explicando o problema resolvido e as mudanças realizadas.

## Licença

Nenhum arquivo de licença foi identificado na raiz do projeto no material analisado. Consulte o mantenedor antes de reutilizar, distribuir ou incorporar o código em outros projetos.

---

<p align="center">
  Feito para colocar ordem no caos financeiro. 🧢
</p>

## Resetar conta

Para desenvolvimento local, execute `gcloud auth application-default login` com uma conta que tenha permissÃ£o para apagar documentos no Firestore. Alternativamente, configure `GOOGLE_APPLICATION_CREDENTIALS` com o caminho para um arquivo JSON de service account mantido fora do repositÃ³rio. A identidade do servidor precisa de permissÃ£o de exclusÃ£o no Firestore e, se o Storage for usado, permissÃ£o de listar e excluir objetos no bucket. Reinicie o servidor depois de configurar as credenciais. NÃ£o envie o JSON da chave em mensagens nem o versione no Git.

O botão **Resetar minha conta** chama `POST /api/reset-account`. A rota valida o Firebase ID token no servidor, apaga recursivamente `users/{uid}` com o Firebase Admin SDK e remove arquivos dos prefixos `users/{uid}/` e `{uid}/` no Storage. A conta de Authentication é mantida. A operação pode ser repetida se houver uma falha durante a limpeza.

Em produção no Google Cloud, configure Application Default Credentials para a identidade do servidor. Em outros ambientes, configure `FIREBASE_SERVICE_ACCOUNT_JSON` como segredo do servidor (JSON da service account), além de `FIREBASE_PROJECT_ID` e `FIREBASE_STORAGE_BUCKET`. Nunca use prefixo `NEXT_PUBLIC_` nas credenciais administrativas. Sem `FIREBASE_STORAGE_BUCKET`, a rota limpa o Firestore e pula a limpeza do Storage; os dados do app atualmente não armazenam arquivos no bucket.
