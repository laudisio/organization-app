# Organização Pessoal — Tarefas, Metas e Calendário

Aplicativo web pessoal de uso exclusivo para centralizar tarefas avulsas e recorrentes, metas com progresso, calendário com eventos de vários dias, lembretes por e-mail, histórico de atividades e relatório semanal automático.

## Arquitetura

- **Frontend (`frontend/`)**: React 18 + TypeScript + Vite + Tailwind CSS, hospedado no **AWS Amplify Hosting** (`amplify.yml`).
- **Domínio compartilhado (`shared/`)**: Tipos, motor de recorrência, cálculos de fuso horário (`America/Sao_Paulo` padrão), ritmo linear de metas e validações.
- **Backend (`backend/`)**: AWS Lambda (Node.js 20 + TypeScript) + **Amazon API Gateway HTTP API v2** + **Amazon DynamoDB** (On-Demand) + **Amazon EventBridge** (lembretes e relatório semanal com navegador fechado) + **Amazon SES** (e-mails).
- **Autenticação exclusiva**: **Amazon Cognito User Pool** com `AllowAdminCreateUserOnly: true` (sem cadastro público) + validação do e-mail autorizado (`ALLOWED_EMAIL`) em todas as rotas do backend.
- **Infraestrutura versionada (`infra/template.yaml`)**: AWS SAM / CloudFormation com permissões IAM mínimas.

## Execução local

1. Instale as dependências:

```bash
npm install
npm run build --workspace=shared
```

2. Em um terminal, inicie a API local (salva dados em `backend/.local-data.json` e captura e-mails em memória):

```bash
LOCAL_DEV_MODE=true ALLOWED_EMAIL=rafalau2202@gmail.com npm run dev:backend
```

3. Em outro terminal, inicie o frontend em modo local:

```bash
VITE_API_URL=http://localhost:4000 VITE_LOCAL_DEV_MODE=true VITE_LOCAL_DEV_EMAIL=rafalau2202@gmail.com npm run dev:frontend
```

4. Acesse `http://localhost:5173` e entre com `rafalau2202@gmail.com` e qualquer senha (mín. 4 caracteres no modo local).

> **Observação:** no modo local, Amazon Cognito e Amazon SES não são acionados (os e-mails ficam em memória no processo local). Para autenticação real, lembretes com navegador fechado e relatório semanal por e-mail, faça o deploy na AWS seguindo [docs/AWS_SETUP.md](docs/AWS_SETUP.md).

## Testes automatizados

```bash
npm test
npm run typecheck
npm run build
```

Os testes cobrem:
- Autenticação e bloqueio de usuários não autorizados no backend (`auth.test.ts`)
- Recorrência diária, semanal, mensal (dias 29/30/31), ocorrências independentes, retenção de atrasadas e edição única vs futura (`recurrence.test.ts`)
- Lembretes por e-mail: fuso horário, cancelamento automático, deduplicação e retentativas com log (`reminders.test.ts`)
- Relatório semanal automático: agendamento por fuso/dia/hora, deduplicação semanal, evolução de metas, resumo recorrente e envio de teste (`weeklyReport.test.ts`)
- Metas, histórico, concorrência otimista (`409 Conflict`) e exportações JSON/CSV (`goalsAndHistory.test.ts`)

## Implantação na AWS e custos

Consulte o guia completo passo a passo (com comandos prontos para o AWS CloudShell, verificação do Amazon SES e estimativa de custos) em **[docs/AWS_SETUP.md](docs/AWS_SETUP.md)**.
